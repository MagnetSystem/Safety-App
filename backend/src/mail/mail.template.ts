export interface MailContent {
  /** The line mail apps show next to the subject. */
  preview?: string;
  /** Opens with the picture of the kitten instead of the plain logo. */
  welcome?: boolean;
  heading: string;
  /** Plain text. Line breaks are kept. */
  paragraphs: string[];
  /** A code to read out or copy, shown large. */
  code?: { label: string; value: string };
  steps?: { title: string; text: string }[];
  button?: { label: string; url: string };
  /** Small print at the end. */
  note?: string;
}

export interface MailBrand {
  /** Where the pictures and the privacy page are, without a slash at the end. */
  site: string;
  supportEmail: string;
}

const COMPANY =
  'Magnet Systems, 1190/1, 4th Floor, 22nd Cross Road, Sector 3, HSR Layout, Bengaluru 560102, India';

const escapeHtml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function mailText(content: MailContent, brand: MailBrand): string {
  const { heading, paragraphs, code, steps, button, note } = content;
  return [
    heading,
    ...paragraphs,
    code && `${code.label}: ${code.value}`,
    steps?.map((s, i) => `${i + 1}. ${s.title}\n   ${s.text}`).join('\n'),
    button && `${button.label}:\n${button.url}`,
    note,
    `--\nSayaa, by ${COMPANY}\nHelp: ${brand.supportEmail}\nPrivacy: ${brand.site}/privacy`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

const INK = '#17131f';
const SOFT = '#5f576c';
const PURPLE = '#4a2f9e';
const FONT = `font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;

/** Mail apps ignore style sheets and most modern layout, so this is tables with inline styles. */
export function mailHtml(content: MailContent, brand: MailBrand): string {
  const { preview, welcome, heading, paragraphs, code, steps, button, note } =
    content;
  const lines = (text: string) => escapeHtml(text).replace(/\r?\n/g, '<br>');
  const row = (html: string, padding: string) =>
    `<tr><td style="padding:${padding};${FONT}">${html}</td></tr>`;
  const table =
    'role="presentation" cellpadding="0" cellspacing="0" border="0"';
  const site = escapeHtml(brand.site);
  const support = escapeHtml(brand.supportEmail);

  const top = welcome
    ? `<tr><td style="background:#f3dde6"><img src="${site}/email/welcome.jpg" width="560" alt="Sayaa. Safety that stays close." style="display:block;width:100%;max-width:560px;height:auto;border:0;${FONT};font-size:22px;color:${PURPLE}"></td></tr>`
    : `<tr><td style="padding:22px 32px;background:#efe6fb"><table ${table}><tr>
<td><img src="${site}/email/logo.png" width="40" height="40" alt="" style="display:block;border:0"></td>
<td style="padding-left:10px;${FONT};font-size:22px;font-weight:700;color:${PURPLE}">Sayaa</td>
</tr></table></td></tr>`;

  const parts = [
    row(
      `<h1 style="margin:0;font-size:25px;line-height:1.25;font-weight:700;color:${INK}">${escapeHtml(heading)}</h1>`,
      '32px 32px 4px',
    ),
    ...paragraphs.map((text) =>
      row(
        `<p style="margin:0;font-size:16px;line-height:1.6;color:${INK}">${lines(text)}</p>`,
        '12px 32px 0',
      ),
    ),
  ];
  if (code) {
    parts.push(
      row(
        `<table ${table} width="100%"><tr><td align="center" style="padding:18px;background:#f5f0fd;border:1px solid #e0d3f7;border-radius:16px;${FONT}">
<div style="font-size:13px;color:${SOFT}">${escapeHtml(code.label)}</div>
<div style="padding-top:4px;font-size:28px;font-weight:700;letter-spacing:4px;color:${PURPLE}">${escapeHtml(code.value)}</div>
</td></tr></table>`,
        '24px 32px 0',
      ),
    );
  }
  if (steps) {
    const items = steps.map(
      (step, i) => `<tr>
<td width="32" valign="top" style="padding:0 14px 18px 0"><div style="width:32px;height:32px;line-height:32px;border-radius:16px;background:#ebe0ff;text-align:center;${FONT};font-size:15px;font-weight:700;color:${PURPLE}">${i + 1}</div></td>
<td valign="top" style="padding:4px 0 18px;${FONT}"><div style="font-size:16px;font-weight:700;color:${INK}">${escapeHtml(step.title)}</div>
<div style="padding-top:3px;font-size:15px;line-height:1.5;color:${SOFT}">${escapeHtml(step.text)}</div></td>
</tr>`,
    );
    parts.push(
      row(
        `<table ${table} width="100%">${items.join('')}</table>`,
        '26px 32px 0',
      ),
    );
  }
  if (button) {
    const url = escapeHtml(button.url);
    parts.push(
      row(
        `<table ${table}><tr><td style="border-radius:999px;background:${INK}"><a href="${url}" style="display:inline-block;padding:15px 30px;${FONT};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none">${escapeHtml(button.label)}</a></td></tr></table>`,
        `${steps ? 8 : 26}px 32px 0`,
      ),
      row(
        `<p style="margin:0;font-size:13px;line-height:1.5;color:${SOFT}">Button not working? Copy this link into your browser:<br><a href="${url}" style="color:${PURPLE};word-break:break-all">${url}</a></p>`,
        '18px 32px 0',
      ),
    );
  }
  if (note) {
    parts.push(
      row(
        `<p style="margin:0;padding-top:18px;border-top:1px solid #ece6f3;font-size:14px;line-height:1.55;color:${SOFT}">${lines(note)}</p>`,
        '24px 32px 0',
      ),
    );
  }

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escapeHtml(heading)}</title></head>
<body style="margin:0;padding:0;background:#f4eff9">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(preview ?? paragraphs[0] ?? '')}</div>
<table ${table} width="100%" style="background:#f4eff9"><tr><td align="center" style="padding:28px 12px">
<table ${table} width="560" style="width:100%;max-width:560px;background:#ffffff;border-radius:24px;overflow:hidden">
${top}
${parts.join('\n')}
<tr><td style="height:34px;line-height:34px;font-size:0">&nbsp;</td></tr>
</table>
<table ${table} width="560" style="width:100%;max-width:560px"><tr><td align="center" style="padding:22px 24px 8px;${FONT};font-size:13px;line-height:1.6;color:${SOFT}">
Need help? Write to <a href="mailto:${support}" style="color:${PURPLE}">${support}</a><br>
<a href="${site}/privacy" style="color:${PURPLE}">Privacy</a> &nbsp;&middot;&nbsp; <a href="${site}/terms" style="color:${PURPLE}">Terms</a><br>
<span style="font-size:12px">${COMPANY}</span>
</td></tr></table>
</td></tr></table>
</body></html>`;
}
