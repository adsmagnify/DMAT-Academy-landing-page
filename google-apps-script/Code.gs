/**
 * DMAT lead capture → Google Sheet + Gmail
 *
 * SETUP (once):
 * 1. Create a Google Sheet named "DMAT Leads" (or any name).
 * 2. script.google.com → New project → paste this entire file.
 * 3. Set NOTIFY_EMAIL below if needed (default adsmagnify@gmail.com).
 * 4. Run setupSheet() once from the editor (Run ▶). Authorize when asked.
 * 5. Deploy → New deployment → Type: Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Copy the Web App URL (/exec) into WEBHOOK_URL in index.html, then deploy the site.
 * 7. IMPORTANT: after any code change, Deploy → Manage deployments → pencil →
 *    Version: New version → Deploy. Old deployments do not pick up new functions.
 * 8. Test: open the /exec URL in Chrome. You must see:
 *    {"ok":true,"service":"DMAT lead webhook"}
 *    If you see "Script function not found: doGet", the live deployment is outdated.
 * 9. Optional: run testEmail() once from the editor to verify Gmail delivery.
 *
 * The sheet ID is stored in Script Properties after setupSheet().
 * To use an existing sheet, set SPREADSHEET_ID below instead.
 */

var NOTIFY_EMAIL = "adsmagnify@gmail.com, pooja@adsmagnify.in, vinay.h@adsmagnify.in";
var SPREADSHEET_ID = "1-k4_cRHcnz8Ulw9ZxP1k0OOhNxQGtcH1rl7U4L8X6R4"; // DMAT Leads spreadsheet
var SHEET_NAME = "Leads";

function setupSheet() {
  var props = PropertiesService.getScriptProperties();
  var id = SPREADSHEET_ID || props.getProperty("SPREADSHEET_ID");
  var ss;
  if (id) {
    ss = SpreadsheetApp.openById(id);
  } else {
    ss = SpreadsheetApp.create("DMAT Leads");
    props.setProperty("SPREADSHEET_ID", ss.getId());
  }
  var sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow([
      "Timestamp",
      "Stage",
      "Name",
      "Email",
      "Mobile",
      "Qualification",
      "Score",
      "Attempt",
      "Scholarship",
      "Code",
      "UTM",
      "Page",
      "Place"
    ]);
    sheet.setFrozenRows(1);
  }
  Logger.log("Sheet ready: " + ss.getUrl());
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";
    var data = JSON.parse(raw);
    if (isDuplicate_(data)) {
      return json_({ ok: true, duplicate: true });
    }
    appendLead_(data);
    maybeEmail_(data);
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function isDuplicate_(data) {
  var cache = CacheService.getScriptCache();
  var key = [
    data.stage || "",
    data.email || "",
    data.mobile || "",
    data.score != null ? String(data.score) : "",
    data.code || "",
    data.place || ""
  ].join("|");
  if (!key || key === "|||||") return false;
  if (cache.get(key)) return true;
  cache.put(key, "1", 90); // 90 seconds
  return false;
}

function doGet() {
  return json_({ ok: true, service: "DMAT lead webhook" });
}

function appendLead_(data) {
  var sheet = getSheet_();
  var utm = data.utm && typeof data.utm === "object" ? JSON.stringify(data.utm) : (data.utm || "");
  sheet.appendRow([
    data.ts || new Date().toISOString(),
    data.stage || "",
    data.name || "",
    data.email || "",
    data.mobile || "",
    data.qualification || "",
    data.score !== undefined && data.score !== null ? data.score : "",
    data.attempt || "",
    data.scholarship || "",
    data.code || "",
    utm,
    data.page || "",
    data.place || ""
  ]);
}

function maybeEmail_(data) {
  var stage = data.stage || "";
  if (
    stage !== "lead_captured" &&
    stage !== "test_passed" &&
    stage !== "test_failed" &&
    stage !== "whatsapp_click"
  ) {
    return;
  }

  var name = data.name || "Unknown";
  var meta = stageMeta_(stage, data);
  var subject = meta.subjectPrefix + " — " + name;
  if (data.score !== undefined && data.score !== null && (stage === "test_passed" || stage === "test_failed")) {
    subject += " · " + data.score + "/10";
  }
  if (stage === "whatsapp_click" && data.code) subject += " · " + data.code;

  var plain = buildPlainBody_(data, meta);
  var html = buildHtmlEmail_(data, meta);

  var opts = {
    to: NOTIFY_EMAIL,
    subject: subject,
    body: plain,
    htmlBody: html,
    name: "DMAT Landing Page"
  };
  if (data.email) opts.replyTo = data.email;
  MailApp.sendEmail(opts);
}

function stageMeta_(stage, data) {
  if (stage === "test_passed") {
    return {
      label: "DMAT passed",
      subjectPrefix: "DMAT passed",
      color: "#16A34A",
      bg: "#ECFDF3",
      summary: (data.name || "Lead") + " scored " + data.score + "/10 and unlocked the scholarship."
    };
  }
  if (stage === "test_failed") {
    return {
      label: "DMAT not passed",
      subjectPrefix: "DMAT not passed",
      color: "#D23B3B",
      bg: "#FEF2F2",
      summary: (data.name || "Lead") + " scored " + data.score + "/10 and did not unlock the scholarship."
    };
  }
  if (stage === "whatsapp_click") {
    return {
      label: "WhatsApp click",
      subjectPrefix: "DMAT WhatsApp click",
      color: "#1FAF5A",
      bg: "#ECFDF5",
      summary: (data.name || "Lead") + " tapped a WhatsApp button on the DMAT page."
    };
  }
  return {
    label: "New registration",
    subjectPrefix: "New DMAT registration",
    color: "#0048AA",
    bg: "#EFF6FF",
    summary: (data.name || "Lead") + " registered and is starting the DMAT."
  };
}

function esc_(v) {
  return String(v == null ? "" : v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatTime_(ts) {
  try {
    var d = ts ? new Date(ts) : new Date();
    return Utilities.formatDate(d, "Asia/Kolkata", "dd MMM yyyy, hh:mm a") + " IST";
  } catch (e) {
    return String(ts || "");
  }
}

function formatUtm_(utm) {
  if (!utm) return "";
  if (typeof utm === "string") return utm === "{}" ? "" : utm;
  if (typeof utm !== "object") return "";
  var keys = Object.keys(utm);
  if (!keys.length) return "";
  return keys
    .map(function (k) {
      return k + "=" + utm[k];
    })
    .join(", ");
}

function cleanPage_(page) {
  if (!page) return "";
  if (String(page).indexOf("file://") === 0) return "Local test (not live site)";
  return String(page);
}

function row_(label, value) {
  if (value === undefined || value === null || value === "") return "";
  return (
    '<tr>' +
    '<td style="padding:10px 12px;border-bottom:1px solid #E8ECF4;color:#5B6685;font-size:13px;width:150px;">' +
    esc_(label) +
    "</td>" +
    '<td style="padding:10px 12px;border-bottom:1px solid #E8ECF4;color:#0D1B3E;font-size:14px;font-weight:600;">' +
    value +
    "</td>" +
    "</tr>"
  );
}

function buildHtmlEmail_(data, meta) {
  var email = data.email || "";
  var mobile = data.mobile || "";
  var score =
    data.score !== undefined && data.score !== null ? esc_(data.score) + "/10" : "";
  var code = data.code ? '<span style="font-family:Consolas,monospace;background:#FFF4D1;padding:2px 8px;border-radius:6px;">' + esc_(data.code) + "</span>" : "";
  var emailCell = email
    ? '<a href="mailto:' + esc_(email) + '" style="color:#0048AA;text-decoration:none;">' + esc_(email) + "</a>"
    : "";
  var mobileCell = mobile
    ? '<a href="tel:' + esc_(mobile) + '" style="color:#0048AA;text-decoration:none;">' + esc_(mobile) + "</a>"
    : "";
  var waCell = mobile
    ? '<a href="https://wa.me/' + esc_(String(mobile).replace(/\D/g, "")) + '" style="color:#1FAF5A;text-decoration:none;font-weight:700;">Open WhatsApp</a>'
    : "";

  var rows =
    row_("Name", esc_(data.name || "")) +
    row_("Email", emailCell) +
    row_("Mobile", mobileCell) +
    row_("WhatsApp", waCell) +
    row_("Qualification", esc_(data.qualification || "")) +
    row_("Score", score) +
    row_("Attempt", esc_(data.attempt || "")) +
    row_("Scholarship", esc_(data.scholarship || "")) +
    row_("Code", code) +
    row_("Button", esc_(data.place || "")) +
    row_("Source / UTM", esc_(formatUtm_(data.utm))) +
    row_("Page", esc_(cleanPage_(data.page))) +
    row_("Time", esc_(formatTime_(data.ts)));

  return (
    '<div style="margin:0;padding:24px;background:#F3F5FA;font-family:Arial,Helvetica,sans-serif;">' +
    '<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #DEE3EE;">' +
    '<div style="background:#0D1B3E;color:#fff;padding:20px 24px;">' +
    '<div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;opacity:.75;">Adsmagnify Academy · DMAT</div>' +
    '<div style="font-size:22px;font-weight:700;margin-top:6px;">' +
    esc_(meta.label) +
    "</div>" +
    "</div>" +
    '<div style="padding:20px 24px 8px;">' +
    '<div style="display:inline-block;background:' +
    meta.bg +
    ";color:" +
    meta.color +
    ';font-size:12px;font-weight:700;padding:6px 10px;border-radius:999px;margin-bottom:12px;">' +
    esc_(meta.label) +
    "</div>" +
    '<p style="margin:0 0 16px;color:#0D1B3E;font-size:15px;line-height:1.5;">' +
    esc_(meta.summary) +
    "</p>" +
    '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#FAFBFD;border:1px solid #E8ECF4;border-radius:12px;">' +
    rows +
    "</table>" +
    '<p style="margin:18px 0 0;color:#5B6685;font-size:12px;line-height:1.5;">Reply to this email to contact the lead directly' +
    (email ? " at " + esc_(email) : "") +
    ".</p>" +
    "</div>" +
    '<div style="padding:14px 24px 20px;color:#8A93A8;font-size:11px;">Sent automatically from the DMAT landing page</div>' +
    "</div></div>"
  );
}

function buildPlainBody_(data, meta) {
  var lines = [
    meta.label.toUpperCase(),
    meta.summary,
    "",
    "Name: " + (data.name || ""),
    "Email: " + (data.email || ""),
    "Mobile: " + (data.mobile || ""),
    "Qualification: " + (data.qualification || "")
  ];
  if (data.score !== undefined && data.score !== null) lines.push("Score: " + data.score + "/10");
  if (data.attempt) lines.push("Attempt: " + data.attempt);
  if (data.scholarship) lines.push("Scholarship: " + data.scholarship);
  if (data.code) lines.push("Code: " + data.code);
  if (data.place) lines.push("Button: " + data.place);
  var utm = formatUtm_(data.utm);
  if (utm) lines.push("UTM: " + utm);
  var page = cleanPage_(data.page);
  if (page) lines.push("Page: " + page);
  lines.push("Time: " + formatTime_(data.ts));
  return lines.join("\n");
}

/** Run this once from the Apps Script editor to verify Gmail works. */
function testEmail() {
  maybeEmail_({
    stage: "test_passed",
    name: "Manual Test",
    email: "test@example.com",
    mobile: "+919999999999",
    qualification: "Graduate",
    score: 9,
    attempt: 1,
    scholarship: "₹2,500",
    code: "DMAT2500-TEST",
    ts: new Date().toISOString(),
    page: "https://dmat.adsmagnifyacademy.com/"
  });
}

function getSheet_() {
  var props = PropertiesService.getScriptProperties();
  var id = SPREADSHEET_ID || props.getProperty("SPREADSHEET_ID");
  if (!id) {
    setupSheet();
    id = SPREADSHEET_ID || props.getProperty("SPREADSHEET_ID");
  }
  var ss = SpreadsheetApp.openById(id);
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow([
      "Timestamp",
      "Stage",
      "Name",
      "Email",
      "Mobile",
      "Qualification",
      "Score",
      "Attempt",
      "Scholarship",
      "Code",
      "UTM",
      "Page",
      "Place"
    ]);
  }
  return sheet;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
