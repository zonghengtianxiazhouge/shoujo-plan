const privateText = /(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-|gh[pousr]_|github_pat_|AKIA)[A-Za-z0-9_-]{8,}|\bBearer\s+\S+|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:^|\D)1[3-9]\d{9}(?:\D|$)|(?:api[_ -]?key|password|密码|身份证)[\s:=：]+\S+)/i;
export const hasPrivateText = (text: string): boolean => privateText.test(text);
