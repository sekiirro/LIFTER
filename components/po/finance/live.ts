import {
  addLineAction,
  closeMonthAction,
  findPaymentAction,
  paySalariesAction,
  readFinanceAction,
  readPurchaseAction,
  recordPaymentAction,
  recordRefundAction,
  recordUpgradeAction,
  setBasesAction,
  setRateAction,
  setValuesAction,
  takeBackAction,
} from '../../../app/(app)/po-finance';
import type { Port } from './port';

/** The Lab's own server. */
export const LIVE: Port = {
  live: true,
  read: readFinanceAction,
  record: recordPaymentAction,
  undo: takeBackAction,
  rate: setRateAction,
  bases: setBasesAction,
  line: addLineAction,
  pay: paySalariesAction,
  prices: setValuesAction,
  close: closeMonthAction,
  purchase: readPurchaseAction,
  refund: recordRefundAction,
  upgrade: recordUpgradeAction,
  find: findPaymentAction,
};
