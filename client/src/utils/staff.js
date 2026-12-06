import { todayKey } from './billing';

/** Attendance marks: code, short letter on the grid, label, badge tone. */
export const ATTENDANCE = [
  ['PRESENT', 'P', 'Present', 'success'],
  ['ABSENT', 'A', 'Absent', 'danger'],
  ['HALF', 'H', 'Half day', 'warning'],
  ['LEAVE', 'L', 'Leave', 'info'],
  ['HOLIDAY', 'Off', 'Holiday / off', 'info'],
];
export const ATT = Object.fromEntries(ATTENDANCE.map(([k, short, label, tone]) => [k, { short, label, tone }]));

export const TXN = {
  SALARY: ['Salary', 1],
  BONUS: ['Bonus', 1],
  DEDUCTION: ['Deduction', -1],
  ADVANCE: ['Advance', -1],
  PAYMENT: ['Salary paid', -1],
};
export const TXN_METHODS = [
  ['CASH', 'Cash'],
  ['UPI', 'UPI'],
  ['BANK', 'Bank transfer'],
  ['OTHER', 'Other'],
];

export const thisMonth = () => todayKey().slice(0, 7);
export const shiftMonth = (month, by) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
export const monthLabel = (month) => new Date(`${month}-15T12:00:00+05:30`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
export const weekday = (day) => new Date(`${day}T12:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'short' });
export const isSunday = (day) => new Date(`${day}T12:00:00+05:30`).getDay() === 0;
export const shiftDay = (day, by) => new Date(new Date(`${day}T12:00:00+05:30`).getTime() + by * 864e5 + 330 * 60000).toISOString().slice(0, 10);
