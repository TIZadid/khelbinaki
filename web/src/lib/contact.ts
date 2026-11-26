// Links to posts, and phone numbers the way people here write them.

export function postPath(id: string): string {
  return `/p/${id}`;
}

export function postUrl(id: string, origin: string): string {
  return `${origin}${postPath(id)}`;
}

// 8801712345678 -> 01712-345678 (the local format people recognise)
export function formatPhone(phone: string): string {
  const match = /^88(0\d{4})(\d{6})$/.exec(phone);
  return match ? `${match[1]}-${match[2]}` : `+${phone}`;
}
