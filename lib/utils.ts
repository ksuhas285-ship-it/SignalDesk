import { clsx, type ClassValue } from 'clsx';

// Small shadcn-compatible class helper. This project avoids the unrelated `cn` npm package.
export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}
