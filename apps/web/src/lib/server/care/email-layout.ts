/**
 * The look of an email, after Camp 404's layout: a table with inline styles, a
 * header, a title, the words, one button and a quiet footer, in this app's
 * dark, square-cornered look.
 *
 * Mail apps are not browsers: no stylesheet, no flexbox, no web fonts. Every
 * colour is also a `bgcolor` attribute, for mail apps that rewrite colours.
 * Everything handed in is escaped here.
 */
export interface EmailWords {
  title: string;
  paragraphs: readonly string[];
  button: { text: string; url: string };
  afterButton: readonly string[];
  footer: string;
}

const BG = "#10121c";
const PANEL = "#181b28";
const CHROME = "#242838";
const LINE = "#353a4e";
const INK = "#edeff6";
const MUTED = "#979cb3";
const FONT = "'IBM Plex Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ESCAPES[c]!);

const words = (list: readonly string[], color: string): string =>
  list
    .map(
      (p) =>
        `<p style="margin:0 0 14px;font-family:${FONT};font-size:15px;line-height:1.55;color:${color}">${esc(p)}</p>`,
    )
    .join("");

export function renderEmail({ title, paragraphs, button, afterButton, footer }: EmailWords): string {
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">',
    `<title>${esc(title)}</title></head>`,
    `<body style="margin:0;padding:0;background:${BG}" bgcolor="${BG}">`,
    // The line an inbox shows after the subject. Hidden in the email itself.
    `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${BG}">${esc(paragraphs[0] ?? "")}</div>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${BG}" style="background:${BG}"><tr><td align="center" style="padding:24px 12px">`,
    // Outlook on Windows ignores max-width, so it gets a fixed-width table.
    '<!--[if mso]><table role="presentation" width="560" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->',
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;border:1px solid ${LINE};border-collapse:collapse">`,
    `<tr><td bgcolor="${CHROME}" style="background:${CHROME};padding:16px 24px;font-family:${FONT};font-size:16px;font-weight:600;color:${INK}">Intake Tracker</td></tr>`,
    `<tr><td bgcolor="${PANEL}" style="background:${PANEL};padding:24px 24px 14px">`,
    `<h1 style="margin:0 0 12px;font-family:${FONT};font-size:21px;line-height:1.3;font-weight:600;color:${INK}">${esc(title)}</h1>`,
    words(paragraphs, INK),
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 20px"><tr>',
    // Outlook ignores padding on a link: mso-padding-alt sizes its button from the cell.
    `<td bgcolor="${INK}" style="background:${INK};mso-padding-alt:13px 22px"><a href="${esc(button.url)}" style="display:inline-block;padding:13px 22px;font-family:${FONT};font-size:15px;font-weight:600;color:${BG};text-decoration:none">${esc(button.text)}</a></td>`,
    "</tr></table>",
    words(afterButton, MUTED),
    "</td></tr>",
    `<tr><td bgcolor="${BG}" style="background:${BG};padding:14px 24px;border-top:1px solid ${LINE};font-family:${FONT};font-size:13px;line-height:1.5;color:${MUTED}">${esc(footer)}</td></tr>`,
    "</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>",
  ].join("");
}
