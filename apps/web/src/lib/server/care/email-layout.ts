/**
 * The look of an email, after Camp 404's layout: a table with inline styles in
 * this app's dark, square-cornered look. Header, title, words, a quoted note,
 * one button, a few facts, sections that explain and a quiet footer.
 *
 * Mail apps are not browsers: no stylesheet, no flexbox, no web fonts, and no
 * pictures, because many hide them until asked. Every colour is also a
 * `bgcolor` attribute, for mail apps that rewrite colours.
 * Everything handed in is escaped here.
 */
export interface EmailWords {
  /** The line an inbox shows after the subject. */
  preview: string;
  title: string;
  intro: string;
  /** Someone's own words. Line breaks are kept. */
  note?: { label: string; text: string } | undefined;
  /** A code to type, large, above the button. */
  code?: string | undefined;
  button: { text: string; url: string };
  facts: readonly (readonly [name: string, value: string])[];
  /** Above the address written out, for when the button does not work. */
  otherwise: string;
  sections: readonly { title: string; text: string }[];
  footer: string;
}

const BG = "#10121c";
const PANEL = "#181b28";
const CHROME = "#242838";
const LINE = "#353a4e";
const INK = "#edeff6";
const SOFT = "#c9cddd";
const MUTED = "#979cb3";
const WATER = "#0ea5e9";
const FONT = "'IBM Plex Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "'IBM Plex Mono',Consolas,Menlo,monospace";

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ESCAPES[c]!);

const font = (size: number, color: string, more = "") =>
  `font-family:${FONT};font-size:${size}px;line-height:1.55;color:${color};${more}`;
const TABLE = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';
const p = (html: string, size: number, color: string, margin: string) =>
  `<p style="margin:${margin};${font(size, color)}">${html}</p>`;
const label = (text: string) =>
  `<p style="margin:0 0 6px;${font(13, MUTED, "font-weight:600;")}">${esc(text)}</p>`;

const quote = (note: { label: string; text: string }): string =>
  `<table ${TABLE} width="100%" style="margin:0 0 24px"><tr>` +
  `<td width="4" bgcolor="${WATER}" style="width:4px;background:${WATER};font-size:0;line-height:0">&nbsp;</td>` +
  `<td bgcolor="${CHROME}" style="background:${CHROME};padding:16px 18px;word-break:break-word">${label(note.label)}` +
  `<p style="margin:0;${font(16, INK)}">${esc(note.text).replaceAll("\n", "<br>")}</p></td></tr></table>`;

const codeBox = (code: string): string =>
  `<table ${TABLE} width="100%" style="margin:0 0 24px"><tr><td style="border:1px solid ${LINE};padding:14px 18px">${label("Your code")}` +
  `<p style="margin:0;font-family:${MONO};font-size:30px;line-height:1.3;font-weight:600;letter-spacing:4px;color:${INK}">${esc(code)}</p></td></tr></table>`;

const factRow = ([name, value]: readonly [string, string]): string =>
  `<tr><td valign="top" width="120" style="width:120px;padding:10px 12px 10px 0;border-top:1px solid ${LINE};${font(14, MUTED)}">${esc(name)}</td>` +
  `<td valign="top" style="padding:10px 0;border-top:1px solid ${LINE};${font(14, SOFT)}">${esc(value)}</td></tr>`;

export function renderEmail({ preview, title, intro, note, code, button, facts, otherwise, sections, footer }: EmailWords): string {
  const url = esc(button.url);
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">',
    `<title>${esc(title)}</title></head>`,
    `<body style="margin:0;padding:0;background:${BG}" bgcolor="${BG}">`,
    `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${BG}">${esc(preview)}</div>`,
    `<table ${TABLE} width="100%" bgcolor="${BG}" style="background:${BG}"><tr><td align="center" style="padding:32px 12px">`,
    // Outlook on Windows ignores max-width, so it gets a fixed-width table.
    `<!--[if mso]><table ${TABLE} width="600" align="center"><tr><td><![endif]-->`,
    `<table ${TABLE} width="100%" style="max-width:600px;border:1px solid ${LINE};border-collapse:collapse">`,
    `<tr><td height="4" bgcolor="${WATER}" style="height:4px;background:${WATER};font-size:0;line-height:0">&nbsp;</td></tr>`,
    `<tr><td bgcolor="${CHROME}" style="background:${CHROME};padding:18px 28px;${font(17, INK, "font-weight:600;")}">Intake Tracker</td></tr>`,
    `<tr><td bgcolor="${PANEL}" style="background:${PANEL};padding:32px 28px 28px">`,
    `<h1 style="margin:0 0 12px;font-family:${FONT};font-size:25px;line-height:1.25;font-weight:600;color:${INK}">${esc(title)}</h1>`,
    p(esc(intro), 16, SOFT, "0 0 24px"),
    note ? quote(note) : "",
    code ? codeBox(code) : "",
    `<table ${TABLE} style="margin:0 0 28px"><tr>`,
    // Outlook ignores padding on a link: mso-padding-alt sizes its button from the cell.
    `<td bgcolor="${INK}" style="background:${INK};mso-padding-alt:15px 30px"><a href="${url}" style="display:inline-block;padding:15px 30px;font-family:${FONT};font-size:16px;font-weight:600;color:${BG};text-decoration:none">${esc(button.text)}</a></td>`,
    "</tr></table>",
    `<table ${TABLE} width="100%" style="margin:0 0 20px;border-bottom:1px solid ${LINE}">${facts.map(factRow).join("")}</table>`,
    p(esc(otherwise), 13, MUTED, "0 0 4px"),
    `<p style="margin:0;font-family:${MONO};font-size:12px;line-height:1.5;word-break:break-all"><a href="${url}" style="color:${SOFT};text-decoration:underline">${url}</a></p>`,
    "</td></tr>",
    ...sections.map(
      (s) =>
        `<tr><td bgcolor="${CHROME}" style="background:${CHROME};padding:22px 28px;border-top:1px solid ${LINE}">` +
        `<h2 style="margin:0 0 6px;${font(15, INK, "font-weight:600;")}">${esc(s.title)}</h2>${p(esc(s.text), 14, SOFT, "0")}</td></tr>`,
    ),
    `<tr><td bgcolor="${BG}" style="background:${BG};padding:18px 28px;border-top:1px solid ${LINE};${font(13, MUTED)}">${esc(footer)}</td></tr>`,
    "</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>",
  ].join("");
}
