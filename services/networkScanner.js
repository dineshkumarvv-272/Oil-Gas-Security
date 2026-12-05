/**
 * services/networkScanner.js
 *
 * Controlled Nmap-backed network assessment for the Attack Simulation page.
 *
 * Safety boundary:
 *   - Only localhost and RFC1918 private IPv4 targets are accepted.
 *   - Hostnames are DNS-resolved before scanning and every resolved address
 *     must be private/loopback.
 *   - The scanner uses TCP connect scanning (-sT), not SYN/raw-packet scans.
 *   - No arbitrary NSE script execution is exposed to the browser.
 */

const dns = require("dns").promises;
const net = require("net");
const { spawn } = require("child_process");

const MAX_CUSTOM_PORTS = 128;
const MAX_SCAN_SECONDS = 90;

const NMAP_BINARY =
  process.env.NMAP_PATH || "nmap";

const OT_PORTS = [
  21,
  22,
  23,
  80,
  102,
  443,
  502,
  161,
  162,
  2404,
  4840,
  20000,
  44818,
  47808,
  55000,
];

const WEB_PORTS = [
  80,
  81,
  443,
  3000,
  5000,
  8000,
  8080,
  8081,
  8443,
  8888,
  9000,
];

const RISKY_SERVICES = new Map([
  [
    21,
    {
      severity: "High",
      reason:
        "FTP commonly exposes clear-text credentials/data.",
    },
  ],
  [
    23,
    {
      severity: "Critical",
      reason:
        "Telnet provides clear-text remote administration.",
    },
  ],
  [
    69,
    {
      severity: "High",
      reason:
        "TFTP has no built-in authentication.",
    },
  ],
  [
    135,
    {
      severity: "Medium",
      reason:
        "Windows RPC endpoint exposed to the network.",
    },
  ],
  [
    139,
    {
      severity: "High",
      reason:
        "NetBIOS/SMB legacy exposure can increase lateral-movement risk.",
    },
  ],
  [
    445,
    {
      severity: "High",
      reason:
        "SMB exposure is a common lateral-movement attack surface.",
    },
  ],
  [
    502,
    {
      severity: "High",
      reason:
        "Modbus/TCP is an OT protocol with weak/no native authentication.",
    },
  ],
  [
    161,
    {
      severity: "Medium",
      reason:
        "SNMP may expose device and operational information.",
    },
  ],
  [
    162,
    {
      severity: "Medium",
      reason:
        "SNMP traps may expose operational information.",
    },
  ],
  [
    1883,
    {
      severity: "High",
      reason:
        "MQTT can expose OT/IoT messaging when authentication/TLS is weak.",
    },
  ],
  [
    2404,
    {
      severity: "High",
      reason:
        "IEC 60870-5-104 is an industrial control protocol and should be tightly restricted.",
    },
  ],
  [
    3389,
    {
      severity: "High",
      reason:
        "RDP exposes a remote administration surface.",
    },
  ],
  [
    44818,
    {
      severity: "High",
      reason:
        "EtherNet/IP is an industrial protocol and should be tightly segmented.",
    },
  ],
  [
    47808,
    {
      severity: "High",
      reason:
        "BACnet/IP is an industrial/building-automation protocol and should be segmented.",
    },
  ],
  [
    20000,
    {
      severity: "High",
      reason:
        "DNP3 exposure can create an industrial-control attack surface.",
    },
  ],
]);

const PROFILES = Object.freeze({
  quick: {
    label: "Quick",
    description:
      "Fast assessment of the most common TCP services.",
    ports: [
      21,
      22,
      23,
      25,
      53,
      80,
      110,
      135,
      139,
      143,
      443,
      445,
      3306,
      3389,
      5432,
      8080,
    ],
    versionArgs: [
      "--version-light",
    ],
  },

  common: {
    label: "Common 100",
    description:
      "Broader TCP assessment using Nmap's 100 most common ports.",
    topPorts: 100,
    versionArgs: [
      "--version-light",
    ],
  },

  ot: {
    label: "OT / Industrial",
    description:
      "Focused assessment of common industrial-control and infrastructure ports.",
    ports: OT_PORTS,
    versionArgs: [
      "--version-light",
    ],
  },

  web: {
    label: "Web Services",
    description:
      "Focused assessment of common HTTP/HTTPS application ports.",
    ports: WEB_PORTS,
    versionArgs: [
      "--version-light",
    ],
  },

  full: {
    label: "Full TCP 1000",
    description:
      "Nmap's top 1000 TCP ports with detailed service detection.",
    topPorts: 1000,
    versionArgs: [
      "--version-all",
    ],
    timeoutSeconds: 90,
  },
});

function isPrivateIPv4(ip) {
  const parts =
    ip.split(".").map(Number);

  if (
    parts.length !== 4 ||
    parts.some(
      (n) =>
        !Number.isInteger(n) ||
        n < 0 ||
        n > 255
    )
  ) {
    return false;
  }

  const [a, b] = parts;

  return (
    a === 127 ||
    a === 10 ||
    (a === 172 &&
      b >= 16 &&
      b <= 31) ||
    (a === 192 &&
      b === 168)
  );
}

function isAllowedAddress(ip) {
  if (net.isIPv4(ip)) {
    return isPrivateIPv4(ip);
  }

  return ip === "::1";
}

async function resolveAllowedTarget(target) {
  const value =
    String(target || "").trim();

  if (
    !value ||
    value.length > 253 ||
    /[\s/\\]/.test(value)
  ) {
    throw new Error(
      "Invalid target format."
    );
  }

  if (net.isIP(value)) {
    if (!isAllowedAddress(value)) {
      throw new Error(
        "Target must be localhost or an RFC1918 private IPv4 address."
      );
    }

    return {
      input: value,
      addresses: [value],
      primaryAddress: value,
    };
  }

  if (
    !/^[a-zA-Z0-9.-]+$/.test(value)
  ) {
    throw new Error(
      "Target must be a hostname or private IPv4 address."
    );
  }

  const records =
    await dns.lookup(value, {
      all: true,
      verbatim: true,
    });

  const addresses =
    [
      ...new Set(
        records.map(
          (record) =>
            record.address
        )
      ),
    ];

  if (
    !addresses.length ||
    addresses.some(
      (ip) =>
        !isAllowedAddress(ip)
    )
  ) {
    throw new Error(
      "Hostname resolves outside the allowed localhost/private-network boundary."
    );
  }

  return {
    input: value,
    addresses,
    primaryAddress:
      addresses[0],
  };
}

function parsePortList(value) {
  if (!Array.isArray(value)) {
    throw new Error(
      "Custom ports must be an array."
    );
  }

  const ports = new Set();

  for (const item of value) {
    const raw =
      String(item).trim();

    if (!/^\d+$/.test(raw)) {
      throw new Error(
        `Invalid port: ${raw}`
      );
    }

    const port = Number(raw);

    if (
      !Number.isInteger(port) ||
      port < 1 ||
      port > 65535
    ) {
      throw new Error(
        `Port ${raw} must be between 1 and 65535.`
      );
    }

    ports.add(port);
  }

  if (!ports.size) {
    throw new Error(
      "At least one custom port is required."
    );
  }

  if (
    ports.size >
    MAX_CUSTOM_PORTS
  ) {
    throw new Error(
      `A maximum of ${MAX_CUSTOM_PORTS} custom ports is allowed.`
    );
  }

  return [
    ...ports,
  ].sort(
    (a, b) => a - b
  );
}

function buildNmapArgs(
  profileName,
  customPorts
) {
  const profile =
    PROFILES[profileName] ||
    PROFILES.quick;

  const args = [
    "-Pn",
    "-sT",
    "-sV",
    "--open",
    "--reason",
    "-T3",
    ...profile.versionArgs,
  ];

  if (profile.ports) {
    args.push(
      "-p",
      profile.ports.join(",")
    );
  } else if (profile.topPorts) {
    args.push(
      "--top-ports",
      String(profile.topPorts)
    );
  } else if (
    profileName === "custom"
  ) {
    args.push(
      "-p",
      parsePortList(
        customPorts
      ).join(",")
    );
  }

  /*
   * Safe/read-only metadata scripts.
   * No exploit, brute-force, vuln or arbitrary
   * NSE script execution is exposed.
   */
  if (
    profileName === "full" ||
    profileName === "ot" ||
    profileName === "web"
  ) {
    args.push(
      "--script",
      "banner,http-title,ssl-cert"
    );
  }

  return args;
}

function getRequestedPortCount(
  profileName,
  customPorts
) {
  const profile =
    PROFILES[profileName] ||
    PROFILES.quick;

  if (profile.ports) {
    return profile.ports.length;
  }

  if (profile.topPorts) {
    return profile.topPorts;
  }

  if (
    profileName === "custom"
  ) {
    return parsePortList(
      customPorts
    ).length;
  }

  return PROFILES.quick
    .ports.length;
}

function decodeXml(value) {
  return String(value || "")
    .replace(
      /&quot;/g,
      '"'
    )
    .replace(
      /&apos;/g,
      "'"
    )
    .replace(
      /&lt;/g,
      "<"
    )
    .replace(
      /&gt;/g,
      ">"
    )
    .replace(
      /&amp;/g,
      "&"
    );
}

function parseXmlAttributes(
  fragment
) {
  const attrs = {};

  for (
    const match of String(
      fragment || ""
    ).matchAll(
      /([A-Za-z_:][\w:.-]*)="([^"]*)"/g
    )
  ) {
    attrs[match[1]] =
      decodeXml(match[2]);
  }

  return attrs;
}

function parseNmapXml(output) {
  const open = [];

  const addressMatches =
    [
      ...output.matchAll(
        /<address\s+([^>]+?)\s*\/>/g
      ),
    ];

  const addresses =
    addressMatches
      .map(
        (match) =>
          parseXmlAttributes(
            match[1]
          ).addr
      )
      .filter(Boolean);

  const statusMatch =
    output.match(
      /<status\s+([^>]+?)\s*\/>/
    );

  const status =
    statusMatch
      ? parseXmlAttributes(
          statusMatch[1]
        )
      : {};

  const hostUp =
    status.state === "up";

  const hostnames =
    [
      ...output.matchAll(
        /<hostname\s+([^>]+?)\s*\/>/g
      ),
    ]
      .map(
        (match) =>
          parseXmlAttributes(
            match[1]
          ).name
      )
      .filter(Boolean);

  const portMatches =
    [
      ...output.matchAll(
        /<port\s+([^>]+?)>([\s\S]*?)<\/port>/g
      ),
    ];

  for (
    const match of portMatches
  ) {
    const portAttrs =
      parseXmlAttributes(
        match[1]
      );

    const body =
      match[2];

    const stateMatch =
      body.match(
        /<state\s+([^>]+?)\s*\/>/
      );

    const serviceMatch =
      body.match(
        /<service\s+([^>]+?)\s*\/>/
      );

    if (!stateMatch) {
      continue;
    }

    const state =
      parseXmlAttributes(
        stateMatch[1]
      );

    if (
      state.state !==
      "open"
    ) {
      continue;
    }

    const service =
      serviceMatch
        ? parseXmlAttributes(
            serviceMatch[1]
          )
        : {};

    const scripts =
      [
        ...body.matchAll(
          /<script\s+([^>]+?)\s*\/>/g
        ),
      ]
        .map(
          (scriptMatch) =>
            parseXmlAttributes(
              scriptMatch[1]
            )
        )
        .filter(
          (script) =>
            script.id &&
            script.output
        )
        .map(
          (script) => ({
            id: script.id,
            output:
              script.output.slice(
                0,
                500
              ),
          })
        );

    const port =
      Number(
        portAttrs.portid
      );

    const risk =
      RISKY_SERVICES.get(
        port
      ) || null;

    open.push({
      port,
      protocol:
        portAttrs.protocol ||
        "tcp",
      state:
        state.state,
      reason:
        state.reason ||
        null,
      service:
        service.name ||
        "unknown",
      product:
        service.product ||
        null,
      version:
        service.version ||
        null,
      extrainfo:
        service.extrainfo ||
        null,
      cpe:
        service.cpe ||
        null,
      scripts,
      risk:
        Boolean(risk),
      severity:
        risk
          ? risk.severity
          : "Info",
      riskReason:
        risk
          ? risk.reason
          : null,
    });
  }

  return {
    addresses: [
      ...new Set(
        addresses
      ),
    ],
    hostUp,
    hostnames: [
      ...new Set(
        hostnames
      ),
    ],
    open,
  };
}

function runNmap(
  target,
  args,
  timeoutSeconds
) {
  return new Promise(
    (resolve, reject) => {
      const fullArgs = [
        ...args,
        "-oX",
        "-",
        target,
      ];

      const child =
        spawn(
          NMAP_BINARY,
          fullArgs,
          {
            windowsHide: true,
            stdio: [
              "ignore",
              "pipe",
              "pipe",
            ],
          }
        );

      let stdout = "";
      let stderr = "";
      let settled = false;

      const finish = (
        fn,
        value
      ) => {
        if (settled) {
          return;
        }

        settled = true;

        clearTimeout(
          timer
        );

        fn(value);
      };

      child.stdout.on(
        "data",
        (chunk) => {
          stdout +=
            chunk.toString();

          if (
            stdout.length >
            2 * 1024 * 1024
          ) {
            child.kill();

            finish(
              reject,
              new Error(
                "Nmap output exceeded the safety limit."
              )
            );
          }
        }
      );

      child.stderr.on(
        "data",
        (chunk) => {
          stderr +=
            chunk.toString();

          if (
            stderr.length >
            256 * 1024
          ) {
            stderr =
              stderr.slice(
                -256 * 1024
              );
          }
        }
      );

      child.on(
        "error",
        (err) => {
          if (
            err.code ===
            "ENOENT"
          ) {
            finish(
              reject,
              new Error(
                "Nmap is not installed or is not available in PATH. Install Nmap and restart the Node.js server."
              )
            );
          } else {
            finish(
              reject,
              new Error(
                `Unable to start Nmap: ${err.message}`
              )
            );
          }
        }
      );

      child.on(
        "close",
        (
          code,
          signal
        ) => {
          if (
            code !== 0 &&
            !stdout.includes(
              "<nmaprun"
            )
          ) {
            const detail =
              stderr.trim() ||
              `Nmap exited with code ${code}${
                signal
                  ? ` (${signal})`
                  : ""
              }.`;

            finish(
              reject,
              new Error(detail)
            );

            return;
          }

          finish(
            resolve,
            {
              stdout,
              stderr,
              code,
            }
          );
        }
      );

      const timer =
        setTimeout(
          () => {
            child.kill();

            finish(
              reject,
              new Error(
                `Nmap scan timed out after ${timeoutSeconds} seconds.`
              )
            );
          },
          timeoutSeconds *
            1000
        );
    }
  );
}

async function scanTarget(
  target,
  profileName = "quick",
  customPorts = []
) {
  const allowed =
    await resolveAllowedTarget(
      target
    );

  const profile =
    PROFILES[profileName] ||
    PROFILES.quick;

  const args =
    buildNmapArgs(
      profileName,
      customPorts
    );

  const timeoutSeconds =
    Math.min(
      profile.timeoutSeconds ||
        45,
      MAX_SCAN_SECONDS
    );

  const startedAt =
    Date.now();

  const {
    stdout,
    stderr,
  } = await runNmap(
    allowed.primaryAddress,
    args,
    timeoutSeconds
  );

  const parsed =
    parseNmapXml(
      stdout
    );

  const open =
    parsed.open.map(
      (item) => {
        const risk =
          RISKY_SERVICES.get(
            item.port
          );

        return {
          ...item,
          risk:
            Boolean(risk),
          severity:
            risk
              ? risk.severity
              : "Info",
          riskReason:
            risk
              ? risk.reason
              : null,
        };
      }
    );

  const severityRank = {
    Critical: 4,
    High: 3,
    Medium: 2,
    Low: 1,
    Info: 0,
  };

  open.sort(
    (a, b) =>
      severityRank[
        b.severity
      ] -
        severityRank[
          a.severity
        ] ||
      a.port - b.port
  );

  const risky =
    open.filter(
      (item) =>
        item.risk
    );

  return {
    scanner: "Nmap",

    target:
      allowed.input,

    resolvedAddresses:
      allowed.addresses,

    hostnames:
      parsed.hostnames,

    profile:
      profileName,

    profileLabel:
      profile.label,

    profileDescription:
      profile.description,

    hostUp:
      parsed.hostUp,

    portsRequested:
      getRequestedPortCount(
        profileName,
        customPorts
      ),

    openPorts:
      open.length,

    riskyPorts:
      risky.length,

    durationMs:
      Date.now() -
      startedAt,

    completedAt:
      new Date().toISOString(),

    commandSummary:
      `nmap ${args.join(
        " "
      )} ${allowed.primaryAddress}`,

    open,

    findings:
      risky.map(
        (item) => ({
          port:
            item.port,

          service:
            item.service,

          severity:
            item.severity,

          finding:
            item.riskReason,

          recommendation:
            recommendationForPort(
              item.port
            ),
        })
      ),

    warnings:
      stderr.trim()
        ? [
            stderr
              .trim()
              .slice(
                0,
                1000
              ),
          ]
        : [],
  };
}

function recommendationForPort(
  port
) {
  const recommendations = {
    21:
      "Disable FTP where possible; use SFTP/FTPS with restricted accounts.",

    23:
      "Disable Telnet and use SSH or another encrypted management protocol.",

    135:
      "Restrict RPC exposure with host/network firewalls and segmentation.",

    139:
      "Disable legacy NetBIOS/SMB where unnecessary and restrict lateral access.",

    445:
      "Restrict SMB to required hosts and enforce modern SMB security settings.",

    502:
      "Place Modbus/TCP behind OT segmentation/firewalls and allow only required peers.",

    161:
      "Restrict SNMP to management hosts and prefer SNMPv3 where supported.",

    1883:
      "Require MQTT authentication/TLS and restrict broker access to trusted clients.",

    2404:
      "Restrict IEC-104 communication to authorized control-center/RTU peers.",

    3389:
      "Restrict RDP through VPN/firewall policy and enforce MFA where available.",

    44818:
      "Restrict EtherNet/IP to required industrial devices and segmented OT zones.",

    47808:
      "Restrict BACnet/IP traffic to authorized building/OT segments.",

    20000:
      "Restrict DNP3 traffic to explicitly authorized control-system peers.",
  };

  return (
    recommendations[
      port
    ] ||
    "Confirm the service is required and restrict access to authorized hosts only."
  );
}

module.exports = {
  scanTarget,
  resolveAllowedTarget,
  parsePortList,
  PROFILES,
  MAX_CUSTOM_PORTS,
};