/**
 * What every Finance panel receives, and where the finance routes are (0.29.0, DEC-40).
 * Must never: hold state. Consumers: components/finance/*.
 */
import type { Run } from '../DeskTools';

export type FinanceProps = { me: string; can: string[]; run: Run; busy: boolean };
export const API = '/api/admin/finance';
