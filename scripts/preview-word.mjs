// Gate for the opt-in preview workflow. A preview needs Nick's word, recorded
// in the PR description as one line:
//   Preview requested by Nick: "<his words>", 29 Nov 14:28
// HTML comments are ignored, so the template's instructions never count, and a
// placeholder or bare text does not match.
const LINE = /^Preview requested by Nick: "[^"<>\n]{3,}", \d{1,2} [A-Z][a-z]{2} \d{2}:\d{2}$/m;
export function hasPreviewWord(body = '') {
  return LINE.test(String(body).replace(/\r/g, '').replace(/<!--[\s\S]*?-->/g, ''));
}
if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) {
  if (hasPreviewWord(process.env.PR_BODY)) console.log('Preview word found.');
  else {
    console.log("::error::The preview label is on, but the PR description has no line like: Preview requested by Nick: \"his words\", 29 Nov 14:28. Previews are opt in: remove the label unless Nick asked for one.");
    process.exit(1);
  }
}
