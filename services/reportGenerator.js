
/*
 * File: services/reportGenerator.js
 * Generates PDF and Word reports for the OT Security application.
 *
 * PDF: Clean layout without the six Executive Summary values.
 * Word: Executive Summary retained.
 */

const PDFDocument = require("pdfkit");

const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  HeadingLevel,
  WidthType,
  AlignmentType,
  BorderStyle,
  ShadingType,
  VerticalAlign,
  PageNumber,
  Footer,
  Header,
} = require("docx");

const { db } = require("../config/firebase");
const { validateChain, getAllBlocks } = require("./blockchainEngine");

const COLORS = {
  navy: "12304A",
  blue: "245B83",
  lightBlue: "EAF2F8",
  paleBlue: "F4F8FB",
  white: "FFFFFF",
  text: "243447",
  muted: "64748B",
  border: "D6E0E8",
  green: "198754",
  red: "B42318",
};

const USER_MGMT_TYPES = [
  "USER_CREATED",
  "USER_ACTIVATED",
  "USER_DEACTIVATED",
  "PASSWORD_RESET_BY_ADMIN",
  "PROFILE_UPDATED",
  "PASSWORD_CHANGED",
];

/* ============================================================
   COMMON HELPER FUNCTIONS
   ============================================================ */

function describeLog(log) {
  switch (log.type) {
    case "LOGIN":
      return `${log.email || "Unknown user"} logged in as ${
        log.role?.replace(/_/g, " ") || "unknown role"
      }`;

    case "LOGIN_FAILED":
      return `Failed login attempt for ${log.email || "unknown user"} (${
        log.reason || "invalid credentials"
      })`;

    case "USER_CREATED":
      return `${log.actor || "Unknown actor"} created a ${
        log.targetRole?.replace(/_/g, " ") || "user"
      } account for ${log.targetEmail || "unknown account"}`;

    case "USER_ACTIVATED":
      return `${log.actor || "Unknown actor"} activated account ${
        log.targetEmail || "unknown account"
      }`;

    case "USER_DEACTIVATED":
      return `${log.actor || "Unknown actor"} deactivated account ${
        log.targetEmail || "unknown account"
      }`;

    case "PASSWORD_RESET_BY_ADMIN":
      return `${log.actor || "Unknown actor"} reset the password for ${
        log.targetEmail || "unknown account"
      }`;

    case "PROFILE_UPDATED":
      return `${log.actor || "Unknown actor"} updated their profile (${
        (log.changes || []).join(", ")
      })`;

    case "PASSWORD_CHANGED":
      return `${log.actor || "Unknown actor"} changed their own password`;

    case "ACCESS_DENIED":
      return `${log.email || "Unknown user"} was denied access to ${
        log.route || "an application route"
      } (required: ${log.required || "unspecified permission"})`;

    default:
      return log.type || "UNKNOWN_EVENT";
  }
}

function formatDateTime(value) {
  if (!value) return "N/A";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return date.toLocaleString();
}

function formatDate(value) {
  if (!value) return "N/A";

  const date = new Date(`${value}T00:00:00`);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return date.toLocaleDateString();
}

function safeText(value, fallback = "N/A") {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  return String(value);
}

function getBlockMeasurements(block) {
  const data = block.data || {};

  return {
    temperature: safeText(data.temperature),
    pressure: safeText(data.pressure),
    flowRate: safeText(data.flowRate),
  };
}

/* ============================================================
   REPORT DATA COLLECTION
   ============================================================ */

async function buildReportData(fromDate, toDate, generatedBy) {
  const fromISO = new Date(
    `${fromDate}T00:00:00.000Z`
  ).toISOString();

  const toISO = new Date(
    `${toDate}T23:59:59.999Z`
  ).toISOString();

  const [allBlocks, allLogsSnapshot, chainStatus] =
    await Promise.all([
      getAllBlocks(),
      db.collection("auditLogs").orderBy("timestamp", "asc").get(),
      validateChain(),
    ]);

  const blocksInRange = allBlocks.filter((block) => {
    const timestamp = new Date(block.timestamp).getTime();
    const start = new Date(fromISO).getTime();
    const end = new Date(toISO).getTime();

    return (
      Number.isFinite(timestamp) &&
      timestamp >= start &&
      timestamp <= end
    );
  });

  const logsInRange = allLogsSnapshot.docs
    .map((document) => document.data())
    .filter((log) => {
      const timestamp = new Date(log.timestamp).getTime();
      const start = new Date(fromISO).getTime();
      const end = new Date(toISO).getTime();

      return (
        Number.isFinite(timestamp) &&
        timestamp >= start &&
        timestamp <= end
      );
    });

  const issues = chainStatus.issues || [];

  const summary = {
    totalBlocks: blocksInRange.length,

    totalLogins: logsInRange.filter(
      (log) => log.type === "LOGIN"
    ).length,

    totalFailedLogins: logsInRange.filter(
      (log) => log.type === "LOGIN_FAILED"
    ).length,

    totalUserManagementActions: logsInRange.filter(
      (log) => USER_MGMT_TYPES.includes(log.type)
    ).length,

    totalAccessDenied: logsInRange.filter(
      (log) => log.type === "ACCESS_DENIED"
    ).length,

    chainValid: Boolean(chainStatus.valid),
    chainTotalBlocks: chainStatus.totalBlocks,
    chainIssueCount: issues.length,
  };

  return {
    fromDate,
    toDate,
    generatedAt: new Date().toISOString(),

    generatedBy: generatedBy || {
      email: "Unknown",
      role: "Unknown",
    },

    summary,

    blocks: blocksInRange,

    logs: logsInRange.map((log) => ({
      ...log,
      description: describeLog(log),
    })),

    chainIssues: issues,
  };
}

/* ============================================================
   PDF LAYOUT HELPERS
   ============================================================ */

function drawDivider(doc, y, color = `#${COLORS.border}`) {
  doc.save();

  doc
    .moveTo(doc.page.margins.left, y)
    .lineTo(
      doc.page.width - doc.page.margins.right,
      y
    )
    .lineWidth(0.7)
    .strokeColor(color)
    .stroke();

  doc.restore();
}

function drawSectionTitle(doc, title, y) {
  doc
    .font("Helvetica-Bold")
    .fontSize(14)
    .fillColor(`#${COLORS.navy}`)
    .text(title, doc.page.margins.left, y);

  return doc.y + 8;
}

function drawPageFooter(doc, pageNumber) {
  const footerY = doc.page.height - 38;

  doc.save();

  doc
    .moveTo(doc.page.margins.left, footerY - 8)
    .lineTo(
      doc.page.width - doc.page.margins.right,
      footerY - 8
    )
    .lineWidth(0.5)
    .strokeColor(`#${COLORS.border}`)
    .stroke();

  doc
    .font("Helvetica")
    .fontSize(8)
    .fillColor(`#${COLORS.muted}`)
    .text(
      "OT SECURITY  |  CONFIDENTIAL",
      doc.page.margins.left,
      footerY,
      { width: 250 }
    );

  doc.text(
    `Page ${pageNumber}`,
    doc.page.width - doc.page.margins.right - 60,
    footerY,
    {
      width: 60,
      align: "right",
    }
  );

  doc.restore();
}

function ensureSpace(doc, requiredHeight) {
  const bottomLimit =
    doc.page.height - doc.page.margins.bottom - 35;

  if (doc.y + requiredHeight > bottomLimit) {
    doc.addPage();
  }
}

function drawReportHeader(doc, reportData) {
  const left = doc.page.margins.left;

  const contentWidth =
    doc.page.width -
    doc.page.margins.left -
    doc.page.margins.right;

  doc
    .font("Helvetica-Bold")
    .fontSize(23)
    .fillColor(`#${COLORS.navy}`)
    .text("OT SECURITY", left, 45);

  doc
    .font("Helvetica")
    .fontSize(10)
    .fillColor(`#${COLORS.blue}`)
    .text("AUDIT & COMPLIANCE REPORT", left, 74);

  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor(`#${COLORS.muted}`)
    .text(
      `Reporting Period: ${formatDate(reportData.fromDate)} - ${formatDate(
        reportData.toDate
      )}`,
      left,
      98
    );

  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor(`#${COLORS.muted}`)
    .text(
      `Generated: ${formatDateTime(reportData.generatedAt)}`,
      left,
      113
    );

  doc
    .moveTo(left, 136)
    .lineTo(left + contentWidth, 136)
    .lineWidth(2)
    .strokeColor(`#${COLORS.blue}`)
    .stroke();

  doc.y = 155;
}

/*
 * The PDF Executive Summary function and its six summary values
 * have intentionally been removed.
 *
 * The PDF proceeds directly from the report header to blockchain
 * integrity, audit activity, and blockchain records.
 */

function drawBlockchainStatus(doc, summary, issues) {
  ensureSpace(doc, 95);

  doc.y = drawSectionTitle(
    doc,
    "Blockchain Integrity",
    doc.y
  );

  const valid = summary.chainValid;

  const statusColor = valid
    ? `#${COLORS.green}`
    : `#${COLORS.red}`;

  const statusText = valid
    ? "INTEGRITY VALIDATION PASSED"
    : "INTEGRITY ISSUES DETECTED";

  doc
    .font("Helvetica-Bold")
    .fontSize(11)
    .fillColor(statusColor)
    .text(statusText, doc.page.margins.left, doc.y);

  doc.y += 20;

  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor(`#${COLORS.text}`)
    .text(
      `Total blockchain blocks: ${safeText(summary.chainTotalBlocks, "0")}`,
      doc.page.margins.left,
      doc.y
    );

  doc.y += 15;

  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor(`#${COLORS.text}`)
    .text(
      `Issues identified: ${issues.length}`,
      doc.page.margins.left,
      doc.y
    );

  doc.y += 20;

  if (issues.length > 0) {
    ensureSpace(doc, 45);

    doc
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor(`#${COLORS.red}`)
      .text("Detected Issues", doc.page.margins.left, doc.y);

    doc.y += 17;

    issues.forEach((issue, index) => {
      const description =
        typeof issue === "string"
          ? issue
          : issue.message ||
            issue.description ||
            JSON.stringify(issue);

      const textHeight = doc.heightOfString(
        `${index + 1}. ${description}`,
        {
          width:
            doc.page.width -
            doc.page.margins.left -
            doc.page.margins.right,
          font: "Helvetica",
          fontSize: 9,
        }
      );

      ensureSpace(doc, textHeight + 12);

      doc
        .font("Helvetica")
        .fontSize(9)
        .fillColor(`#${COLORS.text}`)
        .text(`${index + 1}. ${description}`, {
          width:
            doc.page.width -
            doc.page.margins.left -
            doc.page.margins.right,
        });

      doc.y += 5;
    });
  }

  drawDivider(doc, doc.y + 5);
  doc.y += 22;
}

function drawAuditLogs(doc, logs) {
  ensureSpace(doc, 100);

  doc.y = drawSectionTitle(doc, "Audit Activity", doc.y);

  const left = doc.page.margins.left;

  const contentWidth =
    doc.page.width -
    doc.page.margins.left -
    doc.page.margins.right;

  const dateWidth = 105;
  const typeWidth = 105;
  const descriptionWidth =
    contentWidth - dateWidth - typeWidth;

  function drawColumnHeader(text, x, width, y) {
    doc
      .font("Helvetica-Bold")
      .fontSize(8)
      .fillColor(`#${COLORS.muted}`)
      .text(text.toUpperCase(), x, y, { width });
  }

  let headerY = doc.y + 3;

  drawColumnHeader("Timestamp", left, dateWidth, headerY);

  drawColumnHeader(
    "Event",
    left + dateWidth,
    typeWidth,
    headerY
  );

  drawColumnHeader(
    "Description",
    left + dateWidth + typeWidth,
    descriptionWidth,
    headerY
  );

  doc.y = headerY + 20;

  drawDivider(doc, doc.y);

  if (logs.length === 0) {
    doc.y += 10;

    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor(`#${COLORS.muted}`)
      .text(
        "No audit activity was recorded during this period.",
        left,
        doc.y
      );

    doc.y += 25;
    return;
  }

  logs.forEach((log) => {
    const timestamp = formatDateTime(log.timestamp);
    const event = safeText(log.type);
    const description = safeText(log.description);

    const timestampHeight = doc.heightOfString(timestamp, {
      width: dateWidth - 8,
      font: "Helvetica",
      fontSize: 8,
    });

    const eventHeight = doc.heightOfString(event, {
      width: typeWidth - 8,
      font: "Helvetica-Bold",
      fontSize: 8,
    });

    const descriptionHeight = doc.heightOfString(
      description,
      {
        width: descriptionWidth - 8,
        font: "Helvetica",
        fontSize: 8,
      }
    );

    const rowHeight =
      Math.max(
        timestampHeight,
        eventHeight,
        descriptionHeight
      ) + 14;

    ensureSpace(doc, rowHeight + 5);

    /*
     * If a new page was created, repeat the audit column headings.
     */
    if (doc.y < 75) {
      headerY = doc.y + 3;

      drawColumnHeader(
        "Timestamp",
        left,
        dateWidth,
        headerY
      );

      drawColumnHeader(
        "Event",
        left + dateWidth,
        typeWidth,
        headerY
      );

      drawColumnHeader(
        "Description",
        left + dateWidth + typeWidth,
        descriptionWidth,
        headerY
      );

      doc.y = headerY + 20;
      drawDivider(doc, doc.y);
    }

    const rowY = doc.y;

    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor(`#${COLORS.muted}`)
      .text(timestamp, left, rowY + 6, {
        width: dateWidth - 8,
      });

    doc
      .font("Helvetica-Bold")
      .fontSize(8)
      .fillColor(`#${COLORS.blue}`)
      .text(event, left + dateWidth, rowY + 6, {
        width: typeWidth - 8,
      });

    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor(`#${COLORS.text}`)
      .text(
        description,
        left + dateWidth + typeWidth,
        rowY + 6,
        { width: descriptionWidth - 8 }
      );

    doc.y = rowY + rowHeight;

    drawDivider(doc, doc.y, "#E8EDF2");

    doc.y += 3;
  });

  doc.y += 15;
}

function drawSensorBlocks(doc, blocks) {
  ensureSpace(doc, 100);

  doc.y = drawSectionTitle(
    doc,
    "Blockchain Records",
    doc.y
  );

  const left = doc.page.margins.left;

  const contentWidth =
    doc.page.width -
    doc.page.margins.left -
    doc.page.margins.right;

  const columns = [
    {
      title: "Timestamp",
      width: contentWidth * 0.30,
    },
    {
      title: "Temperature",
      width: contentWidth * 0.20,
    },
    {
      title: "Pressure",
      width: contentWidth * 0.20,
    },
    {
      title: "Flow Rate",
      width: contentWidth * 0.30,
    },
  ];

  let x = left;

  columns.forEach((column) => {
    doc
      .font("Helvetica-Bold")
      .fontSize(8)
      .fillColor(`#${COLORS.muted}`)
      .text(column.title.toUpperCase(), x, doc.y, {
        width: column.width - 5,
      });

    x += column.width;
  });

  doc.y += 20;

  drawDivider(doc, doc.y);

  doc.y += 4;

  if (blocks.length === 0) {
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor(`#${COLORS.muted}`)
      .text(
        "No blockchain records found for this period.",
        left,
        doc.y
      );

    doc.y += 25;
    return;
  }

  blocks.forEach((block) => {
    const measurements = getBlockMeasurements(block);

    const values = [
      formatDateTime(block.timestamp),
      measurements.temperature,
      measurements.pressure,
      measurements.flowRate,
    ];

    const heights = values.map((value, index) =>
      doc.heightOfString(value, {
        width: columns[index].width - 5,
        font: "Helvetica",
        fontSize: 8,
      })
    );

    const rowHeight = Math.max(...heights) + 12;

    ensureSpace(doc, rowHeight + 5);

    const rowY = doc.y;
    let currentX = left;

    values.forEach((value, index) => {
      doc
        .font("Helvetica")
        .fontSize(8)
        .fillColor(`#${COLORS.text}`)
        .text(value, currentX, rowY + 5, {
          width: columns[index].width - 5,
        });

      currentX += columns[index].width;
    });

    doc.y = rowY + rowHeight;

    drawDivider(doc, doc.y, "#E8EDF2");

    doc.y += 3;
  });

  doc.y += 15;
}

/* ============================================================
   PDF REPORT GENERATION
   ============================================================ */

function generatePdfReport(reportData) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "A4",
        layout: "portrait",

        margins: {
          top: 45,
          bottom: 55,
          left: 45,
          right: 45,
        },

        bufferPages: true,

        info: {
          Title: "OT Security Audit Report",
          Author:
            reportData.generatedBy?.email || "OT Security",
          Subject: "OT Security Audit and Compliance Report",
        },
      });

      const chunks = [];

      doc.on("data", (chunk) => chunks.push(chunk));

      doc.on("error", reject);

      doc.on("end", () => {
        resolve(Buffer.concat(chunks));
      });

      // Report header.
      drawReportHeader(doc, reportData);

      // Six Executive Summary values intentionally removed.
      // Start directly with blockchain integrity.
      drawBlockchainStatus(
        doc,
        reportData.summary,
        reportData.chainIssues || []
      );

      // Audit activity.
      drawAuditLogs(doc, reportData.logs || []);

      // Blockchain records.
      drawSensorBlocks(doc, reportData.blocks || []);

      // Add footers after all report pages have been created.
      const range = doc.bufferedPageRange();

      for (
        let i = range.start;
        i < range.start + range.count;
        i++
      ) {
        doc.switchToPage(i);
        drawPageFooter(doc, i + 1);
      }

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

/*
 * Compatibility alias for routes that use renderPdf().
 */
async function renderPdf(reportData) {
  return generatePdfReport(reportData);
}

/* ============================================================
   WORD DOCUMENT HELPERS
   ============================================================ */

function makeCell(text, options = {}) {
  const fill = options.fill || COLORS.white;
  const isHeader = Boolean(options.header);

  return new TableCell({
    width: {
      size: options.width || 25,
      type: WidthType.PERCENTAGE,
    },

    shading: {
      type: ShadingType.CLEAR,
      fill,
    },

    verticalAlign: VerticalAlign.CENTER,

    margins: {
      top: 55,
      bottom: 55,
      left: 75,
      right: 75,
    },

    borders: {
      top: {
        style: BorderStyle.SINGLE,
        size: 4,
        color: COLORS.border,
      },
      bottom: {
        style: BorderStyle.SINGLE,
        size: 4,
        color: COLORS.border,
      },
      left: {
        style: BorderStyle.SINGLE,
        size: 4,
        color: COLORS.border,
      },
      right: {
        style: BorderStyle.SINGLE,
        size: 4,
        color: COLORS.border,
      },
    },

    children: [
      new Paragraph({
        spacing: {
          before: 0,
          after: 0,
        },

        children: [
          new TextRun({
            text: safeText(text),
            bold: isHeader || Boolean(options.bold),
            color: isHeader
              ? COLORS.white
              : COLORS.text,
            size: options.size || 16,
            font: "Arial",
          }),
        ],
      }),
    ],
  });
}

function makeTable(headers, rows, options = {}) {
  const columnCount = headers.length;

  const widths =
    options.widths ||
    headers.map(() => 100 / columnCount);

  const headerRow = new TableRow({
    tableHeader: true,

    children: headers.map((header, index) =>
      makeCell(header, {
        header: true,
        fill: COLORS.navy,
        width: widths[index],
        size: 15,
      })
    ),
  });

  const dataRows = rows.map((row, rowIndex) =>
    new TableRow({
      cantSplit: true,

      children: row.map((value, index) =>
        makeCell(value, {
          width: widths[index],

          fill:
            rowIndex % 2 === 0
              ? COLORS.white
              : COLORS.paleBlue,

          size: 14,
        })
      ),
    })
  );

  if (dataRows.length === 0) {
    dataRows.push(
      new TableRow({
        children: [
          new TableCell({
            columnSpan: headers.length,

            shading: {
              type: ShadingType.CLEAR,
              fill: COLORS.paleBlue,
            },

            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text:
                      options.emptyMessage ||
                      "No records available.",
                    font: "Arial",
                    size: 14,
                    color: COLORS.muted,
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );
  }

  return new Table({
    width: {
      size: 100,
      type: WidthType.PERCENTAGE,
    },

    columnWidths: widths.map(
      (width) => Math.round(width * 100)
    ),

    margins: {
      top: 70,
      bottom: 70,
      left: 90,
      right: 90,
    },

    rows: [headerRow, ...dataRows],
  });
}

function heading(
  text,
  level = HeadingLevel.HEADING_1
) {
  return new Paragraph({
    heading: level,

    spacing: {
      before: 160,
      after: 70,
      keepNext: true,
    },

    border: {
      bottom: {
        style: BorderStyle.SINGLE,
        size: 8,
        color: COLORS.blue,
        space: 5,
      },
    },

    children: [
      new TextRun({
        text,
        bold: true,
        color: COLORS.navy,
        font: "Arial",
      }),
    ],
  });
}

function bodyText(text, options = {}) {
  return new Paragraph({
    spacing: {
      before: options.before || 0,
      after: options.after ?? 60,
    },

    children: [
      new TextRun({
        text: String(text),
        font: "Arial",
        size: options.size || 20,
        color: options.color || COLORS.text,
        bold: Boolean(options.bold),
      }),
    ],
  });
}

/* ============================================================
   WORD DOCUMENT GENERATION
   Executive Summary intentionally retained in Word.
   ============================================================ */

async function renderDocx(report) {
  const summary = report.summary;

  const summaryRows = [
    ["Blocks Generated", summary.totalBlocks],
    ["Successful Logins", summary.totalLogins],
    ["Failed Login Attempts", summary.totalFailedLogins],
    [
      "User Management Actions",
      summary.totalUserManagementActions,
    ],
    ["Access Denied Events", summary.totalAccessDenied],
    [
      "Current Blockchain Status",
      summary.chainValid
        ? "VALID"
        : "TAMPERING DETECTED",
    ],
    ["Total Blocks in Chain", summary.chainTotalBlocks],
    [
      "Integrity Issues Detected",
      summary.chainIssueCount,
    ],
  ];

  const blockRows = report.blocks.map((block) => {
    const measurements = getBlockMeasurements(block);

    return [
      block.index,
      formatDateTime(block.timestamp),
      measurements.temperature,
      measurements.pressure,
      measurements.flowRate,
      block.hash || "N/A",
    ];
  });

  const logRows = report.logs.map((log) => [
    formatDateTime(log.timestamp),
    String(log.type || "UNKNOWN").replace(/_/g, " "),
    log.description || "N/A",
  ]);

  const issueRows = report.chainIssues.map((issue) => [
    safeText(issue.blockIndex),
    safeText(issue.type),
    safeText(issue.message || issue.description),
  ]);

  const doc = new Document({
    creator: safeText(report.generatedBy?.email),
    title: "OT Security - System Report",
    subject: "Industrial OT Security and Blockchain Audit Report",
    description: "Generated OT security report",

    styles: {
      default: {
        document: {
          run: {
            font: "Arial",
            size: 20,
            color: COLORS.text,
          },

          paragraph: {
            spacing: {
              after: 100,
            },
          },
        },

        title: {
          run: {
            font: "Arial",
            size: 36,
            bold: true,
            color: COLORS.white,
          },
        },

        heading1: {
          run: {
            font: "Arial",
            size: 25,
            bold: true,
            color: COLORS.navy,
          },
        },
      },
    },

    sections: [
      {
        properties: {
          page: {
            size: {
              width: 11906,
              height: 16838,
            },

            margin: {
              top: 850,
              right: 800,
              bottom: 850,
              left: 800,
            },
          },
        },

        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,

                children: [
                  new TextRun({
                    text:
                      "OT SECURITY | CONFIDENTIAL REPORT",
                    font: "Arial",
                    size: 16,
                    color: COLORS.muted,
                  }),
                ],
              }),
            ],
          }),
        },

        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,

                children: [
                  new TextRun({
                    text:
                      "OT Security System Report | Page ",
                    font: "Arial",
                    size: 16,
                    color: COLORS.muted,
                  }),

                  new TextRun({
                    children: [PageNumber.CURRENT],
                    font: "Arial",
                    size: 16,
                    color: COLORS.muted,
                  }),
                ],
              }),
            ],
          }),
        },

        children: [
          // Word report title.
          new Paragraph({
            heading: HeadingLevel.TITLE,

            shading: {
              type: ShadingType.CLEAR,
              fill: COLORS.navy,
            },

            spacing: {
              before: 100,
              after: 120,
            },

            indent: {
              left: 160,
              right: 160,
            },

            children: [
              new TextRun({
                text: "OT SECURITY",
                bold: true,
                font: "Arial",
                size: 36,
                color: COLORS.white,
              }),
            ],
          }),

          new Paragraph({
            shading: {
              type: ShadingType.CLEAR,
              fill: COLORS.navy,
            },

            spacing: {
              after: 180,
            },

            indent: {
              left: 160,
              right: 160,
            },

            children: [
              new TextRun({
                text: "SYSTEM REPORT",
                font: "Arial",
                size: 23,
                color: COLORS.white,
              }),
            ],
          }),

          bodyText(
            `Reporting period: ${formatDate(report.fromDate)} - ${formatDate(report.toDate)}`,
            {
              bold: true,
              size: 21,
              after: 100,
            }
          ),

          bodyText(
            `Generated on: ${formatDateTime(report.generatedAt)}`,
            { size: 18 }
          ),

          bodyText(
            `Generated by: ${safeText(report.generatedBy?.email)}`,
            { size: 18 }
          ),

          bodyText(
            `Role: ${safeText(report.generatedBy?.role).replace(/_/g, " ")}`,
            {
              size: 18,
              after: 180,
            }
          ),

          // Keep the Word Executive Summary.
          heading("Executive Summary"),

          makeTable(
            ["Metric", "Value"],
            summaryRows,
            {
              widths: [65, 35],
              emptyMessage: "No summary data available.",
            }
          ),

          // Blockchain records.
          heading(`Blockchain Records (${report.blocks.length})`),

          makeTable(
            [
              "Index",
              "Timestamp",
              "Temperature",
              "Pressure",
              "Flow Rate",
              "SHA-256 Hash",
            ],
            blockRows,
            {
              widths: [8, 25, 15, 13, 15, 24],
              emptyMessage:
                "No blockchain records were found for this period.",
            }
          ),

          // Audit activity.
          heading(`Audit & Validation Logs (${report.logs.length})`),

          makeTable(
            ["Timestamp", "Event Type", "Description"],
            logRows,
            {
              widths: [27, 23, 50],
              emptyMessage:
                "No audit events were recorded during this period.",
            }
          ),

          // Blockchain integrity issues.
          heading(
            `Blockchain Integrity Issues (${report.chainIssues.length})`
          ),

          bodyText(
            report.summary.chainValid
              ? "The current blockchain validation reports a valid chain."
              : "The current blockchain validation reports integrity issues.",
            {
              bold: true,

              color: report.summary.chainValid
                ? COLORS.green
                : COLORS.red,

              after: 120,
            }
          ),

          makeTable(
            ["Block Index", "Issue Type", "Details"],
            issueRows,
            {
              widths: [18, 25, 57],

              emptyMessage: report.summary.chainValid
                ? "No integrity issues were reported by the current chain validation."
                : "The chain is marked invalid, but no issue details were returned.",
            }
          ),

          new Paragraph({
            spacing: {
              before: 300,
              after: 80,
            },

            children: [
              new TextRun({
                text: "End of Report",
                bold: true,
                font: "Arial",
                size: 18,
                color: COLORS.navy,
              }),
            ],
          }),

          bodyText(
            "This report contains system activity, blockchain records, and integrity validation information for the selected reporting period. The blockchain status reflects the current full-chain validation.",
            {
              size: 16,
              color: COLORS.muted,
            }
          ),
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}

/* ============================================================
   MODULE EXPORTS
   ============================================================ */

module.exports = {
  buildReportData,
  renderPdf,
  generatePdfReport,
  renderDocx,
};
