import { formats } from './fmt';
import { t } from './i18n';

export { esc } from './fmt';
export const { fmtDistance, fmtLightTime, fmtPeriod, fmtMass } = formats(t);
