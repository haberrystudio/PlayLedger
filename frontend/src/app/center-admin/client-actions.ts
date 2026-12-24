// The server actions as the screens use them: the answer when it worked, or an Error with the reason.
// Screens import from here, not from "./actions", so the reason also shows on the live site.

import * as server from "./actions";
import type { Failed } from "./reply";

export { centerSignOut } from "./actions";

function ask<A extends unknown[], T>(action: (...args: A) => Promise<T | Failed>) {
  return async (...args: A): Promise<Exclude<T, Failed>> => {
    let answer: T | Failed;
    try {
      answer = await action(...args);
    } catch {
      throw new Error("No connection. Check the internet and try again.");
    }
    if (answer && typeof answer === "object" && "__failed" in answer) throw new Error((answer as Failed).__failed);
    return answer as Exclude<T, Failed>;
  };
}

export const createBranchCenterAction = ask(server.createBranchCenterAction);
export const switchBranchCenterAction = ask(server.switchBranchCenterAction);
export const createStaffAction = ask(server.createStaffAction);
export const updateStaffAction = ask(server.updateStaffAction);
export const updateCenterSettingsAction = ask(server.updateCenterSettingsAction);
export const createStationAction = ask(server.createStationAction);
export const updateStationAction = ask(server.updateStationAction);
export const deleteStationAction = ask(server.deleteStationAction);
export const startSessionAction = ask(server.startSessionAction);
export const pauseSessionAction = ask(server.pauseSessionAction);
export const resumeSessionAction = ask(server.resumeSessionAction);
export const stopSessionAction = ask(server.stopSessionAction);
export const settleSlipAction = ask(server.settleSlipAction);
export const saveFloorPlanAction = ask(server.saveFloorPlanAction);
export const extendSessionAction = ask(server.extendSessionAction);
export const addSessionExtraAction = ask(server.addSessionExtraAction);
export const transferStationAction = ask(server.transferStationAction);
export const saveRateConfigAction = ask(server.saveRateConfigAction);
export const createShopSaleAction = ask(server.createShopSaleAction);
export const createGroupBillAction = ask(server.createGroupBillAction);
export const addBillItemAction = ask(server.addBillItemAction);
export const applyBillDiscountAction = ask(server.applyBillDiscountAction);
export const collectBillPaymentsAction = ask(server.collectBillPaymentsAction);
export const refundBillPaymentAction = ask(server.refundBillPaymentAction);
export const createBookingAction = ask(server.createBookingAction);
export const updateBookingStatusAction = ask(server.updateBookingStatusAction);
export const convertBookingToSessionAction = ask(server.convertBookingToSessionAction);
export const addToQueueAction = ask(server.addToQueueAction);
export const seatQueueEntryAction = ask(server.seatQueueEntryAction);
export const createCustomerProfileAction = ask(server.createCustomerProfileAction);
export const issuePlayerPassAction = ask(server.issuePlayerPassAction);
export const redeemPassUnitAction = ask(server.redeemPassUnitAction);
export const createOrUpdateProductAction = ask(server.createOrUpdateProductAction);
export const adjustProductStockAction = ask(server.adjustProductStockAction);
export const reportEquipmentIssueAction = ask(server.reportEquipmentIssueAction);
export const resolveEquipmentIssueAction = ask(server.resolveEquipmentIssueAction);
export const readDrawerAction = ask(server.readDrawerAction);
export const openShiftAction = ask(server.openShiftAction);
export const recordCashMovementAction = ask(server.recordCashMovementAction);
export const closeShiftWithCountAction = ask(server.closeShiftWithCountAction);
export const getExpensesAction = ask(server.getExpensesAction);
export const createExpenseAction = ask(server.createExpenseAction);
export const deleteExpenseAction = ask(server.deleteExpenseAction);
export const getReportsSummaryAction = ask(server.getReportsSummaryAction);
export const createTournamentAction = ask(server.createTournamentAction);
export const registerTournamentEntryAction = ask(server.registerTournamentEntryAction);
export const syncOfflineActionsAction = ask(server.syncOfflineActionsAction);
