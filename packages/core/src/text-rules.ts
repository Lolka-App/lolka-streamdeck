export function textViolations(text: string): string[] {
  const problems: string[] = [];
  if (text.includes("—")) problems.push("длинное тире «—»");
  if (/ - /.test(text)) problems.push("дефис с пробелами « - »");
  if (/\p{Extended_Pictographic}/u.test(text)) problems.push("эмодзи");
  return problems;
}
