
"use strict";

const net = require("net");

const {
  scanTarget: runNetworkScan,
  resolveAllowedTarget,
  parsePortList,
  PROFILES,
  MAX_CUSTOM_PORTS,
} = require("./networkScanner");

// Allow localhost and private IPv4 addresses.
// Hostnames are resolved and checked again by networkScanner.js.
function isAllowedTarget(target) {
  const value = String(target || "").trim();

  if (!value || value.length > 253 || /[\s/\\]/.test(value)) {
    return false;
  }

  if (net.isIP(value)) {
    if (value === "::1") return true;
    if (!net.isIPv4(value)) return false;

    const parts = value.split(".").map(Number);
    const [a, b] = parts;

    return (
      a === 127 ||
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }

  return (
    value.toLowerCase() === "localhost" ||
    /^[a-zA-Z0-9.-]+$/.test(value)
  );
}

// Return the ports requested by the selected scan mode.
function resolvePortList(mode = "quick", customPorts = []) {
  if (mode === "custom") {
    return parsePortList(customPorts);
  }

  const profile = PROFILES[mode] || PROFILES.quick;

  if (profile.ports) {
    return [...new Set(profile.ports)].sort((a, b) => a - b);
  }

  if (profile.topPorts) {
    // The exact ports are selected by Nmap's top-ports option.
    return Array.from(
      { length: profile.topPorts },
      (_, index) => index + 1
    );
  }

  return [...PROFILES.quick.ports];
}

// Scan target with selected mode or port list
async function scanTarget(target, mode = "quick", customPorts = []) {
  if (Array.isArray(mode)) {
    const validatedTarget = await resolveAllowedTarget(target);
    const validatedPorts = parsePortList(mode);
    const result = await runNetworkScan(
      validatedTarget.input,
      "custom",
      validatedPorts
    );
    return {
      ...result,
      open: result.open || [],
    };
  }

  const result = await runNetworkScan(target, mode, customPorts);
  return {
    ...result,
    open: result.open || [],
  };
}

module.exports = {
  isAllowedTarget,
  scanTarget,
  resolvePortList,
  MAX_CUSTOM_PORTS,
  PROFILES,
};
