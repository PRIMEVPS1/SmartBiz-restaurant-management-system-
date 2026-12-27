// src/lib/backupScript.js — the Google Apps Script the owner pastes into their own Google account
export const backupScript = (url, anon, key) => `// SmartBiz daily backup. Keep this script private (it contains your backup key).
const URL = '${url}';
const ANON = '${anon}';
const KEY = '${key}';

function setup() {            // run this once
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('backup').timeBased().everyDays(1).atHour(2).create();
  backup();
}

function call(body) {
  const r = UrlFetchApp.fetch(URL + '/rest/v1/rpc/export_backup', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: ANON, Authorization: 'Bearer ' + ANON }, payload: JSON.stringify(body) });
  if (r.getResponseCode() !== 200) throw new Error(r.getContentText());
  return JSON.parse(r.getContentText());
}

function csv(rows) {
  const cols = [...new Set(rows.flatMap(Object.keys))];
  const cell = v => {
    if (v === null || v === undefined) return '';
    let s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (typeof v === 'string' && /^[=+@-]/.test(s)) s = "'" + s;   // no spreadsheet formulas
    return '"' + s.replace(/"/g, '""') + '"';
  };
  return '\\uFEFF' + [cols.join(',')].concat(rows.map(r => cols.map(c => cell(r[c])).join(','))).join('\\r\\n');
}

function backup() {
  const files = [];
  call({ p_key: KEY }).forEach(table => {
    let rows = [], page;
    do { page = call({ p_key: KEY, p_table: table, p_offset: rows.length }); rows = rows.concat(page); } while (page.length === 1000);
    if (rows.length) files.push(Utilities.newBlob('', 'text/csv', table + '.csv').setDataFromString(csv(rows), 'UTF-8'));
  });
  if (!files.length) return;
  const name = 'smartbiz-backup-' + Utilities.formatDate(new Date(), 'Asia/Colombo', 'yyyy-MM-dd') + '.zip';
  const zip = Utilities.zip(files, name);
  const found = DriveApp.getFoldersByName('SmartBiz Backup');
  const folder = found.hasNext() ? found.next() : DriveApp.createFolder('SmartBiz Backup');
  folder.createFile(zip);
  const old = folder.getFiles();                       // keep 30 days
  while (old.hasNext()) {
    const f = old.next();
    if (f.getName().indexOf('smartbiz-backup-') === 0 && Date.now() - f.getDateCreated().getTime() > 30 * 864e5) f.setTrashed(true);
  }
  GmailApp.search('from:me to:me subject:smartbiz-backup older_than:30d').forEach(t => t.moveToTrash());   // old backup mails
  if (zip.getBytes().length < 20e6) MailApp.sendEmail(Session.getEffectiveUser().getEmail(), name, 'Your SmartBiz backup is attached.', { attachments: [zip] });
}
`
