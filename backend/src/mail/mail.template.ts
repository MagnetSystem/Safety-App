export interface MailContent {
  heading: string;
  /** Plain text. Line breaks are kept. */
  paragraphs: string[];
  button?: { label: string; url: string };
  /** Small print under the button. */
  note?: string;
}

const escapeHtml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function mailText({
  heading,
  paragraphs,
  button,
  note,
}: MailContent): string {
  return [
    heading,
    ...paragraphs,
    button && `${button.label}:\n${button.url}`,
    note,
    'Sayaa',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Mail apps ignore style sheets, so every style is inline. */
export function mailHtml({
  heading,
  paragraphs,
  button,
  note,
}: MailContent): string {
  const paragraph = (text: string, style: string) =>
    `<p style="margin:0 0 16px;${style}">${escapeHtml(text).replace(/\r?\n/g, '<br>')}</p>`;
  const link = button && escapeHtml(button.url);
  return `<!doctype html>
<html lang="en"><body style="margin:0;padding:24px 12px;background:#f6f1fb;font-family:Arial,Helvetica,sans-serif;color:#17131f">
<div style="max-width:480px;margin:0 auto;padding:28px;background:#ffffff;border-radius:20px">
<p style="margin:0 0 20px;font-size:18px;font-weight:bold;color:#4a2fa0">Sayaa</p>
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3">${escapeHtml(heading)}</h1>
${paragraphs.map((text) => paragraph(text, 'font-size:16px;line-height:1.5')).join('\n')}
${
  button
    ? `<p style="margin:24px 0"><a href="${link}" style="display:inline-block;padding:14px 26px;border-radius:999px;background:#17131f;color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none">${escapeHtml(button.label)}</a></p>
<p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:#645d70">If the button does not open, copy this link into your browser:<br><span style="word-break:break-all">${link}</span></p>`
    : ''
}
${note ? paragraph(note, 'font-size:13px;line-height:1.5;color:#645d70') : ''}
</div></body></html>`;
}
