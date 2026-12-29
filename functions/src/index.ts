/**
 * eFundaHR Cloud Functions. One folder per feature; export each function here.
 * Next steps (EMP501, payment requests, applications) follow the same pattern.
 */
import { chatFunctions } from 'efunda_chat_functions';
import './config';
import { chatOptions } from './chat/chat';

export { createTenant, setModules, setTenantStatus, updateTenant } from './tenants/tenants';
export { addMember, updateMember } from './people/members';
export { inviteEmployee } from './people/invite';
export { acceptInviteLink, createInviteLink, openInviteLink } from './people/inviteLink';
export { clock, decideTime, hoursReview, objectToTime, saveShifts, saveTime, saveTimeSettings } from './hours/hours';
export { answerInterview, answerOffer, makeAccount, openApplicationPaper, saveApplication, tidyJobsNightly, withdrawApplication } from './jobs/apply';
export { saveJob, setJobStatus } from './jobs/jobs';
export { decideApplications, jobReview, makeOffer, planInterview, saveReview } from './jobs/panel';
export { askQuestion, openBidPaper, saveBid, tidyTendersOften, withdrawBid } from './procurement/bids';
export { decideAward, proposeAward, scoreBid, setBidAside, tenderReview } from './procurement/evaluate';
export { answerQuote, cancelQuote, chooseQuote, compareQuote, createQuoteLink, extendQuote, openQuoteLink, saveQuote, saveQuoteLimit, typeQuote } from './procurement/quotes';
export { addTenderFile, answerQuestion, listTenders, openBids, openTenderFile, removeTenderFile, saveTender, setTenderStatus } from './procurement/tenders';
export { addMoneyFile, decidePayeeBank, openMoneyFile, openPayeeBank, savePayee, savePayeeBank, setPayeeStatus } from './payments/payees';
export { cancelPayment, closePaymentFile, decidePayment, makePaymentFile, paymentReturned, savePayment, submitPayment } from './payments/payments';
export { addWorkFile, contractsNightly, decideWork, myContracts, openWorkFile, saveContract, saveWork, setContract } from './payments/contracts';
export { addPaymentProof, openPaymentSlip } from './payments/slip';
export { addFleetPaper, decideFleetPaper, openFleetPaper, saveDriver, saveVehicle, setFleetStatus } from './transport/fleet';
export { countTrips, myTransport, myTrips, repeatTrip, savePickup, saveTrip, stepTrip, transportNightly, transportPeople } from './transport/trips';
export { createPayLink, openPayLink, savePayLinkBank } from './payments/refunds';
export { billingNightly, billingOverview, checkInvoice, closeInvoice, openInvoice, openStatement, payInvoice, paystackHook, savePrices, setBilling, setSubscription, startBusiness } from './billing/billing';
export { countHelpdeskWork } from './hours/proof';
export { openEmployeePrivate, saveEmployee, saveEmployeePrivate, setEmployeeStatus } from './people/employees';
export { decideDocument, documentUploaded, openDocument } from './documents/documents';
export { decideBank, openBank, saveBank } from './bank/bank';
export { makeBankFile, savePayingAccount } from './bank/bankFiles';
export {
  cancelPayRun, createPayRun, decidePayRun, refreshPayRun, savePayDetails, savePayRunLine, submitPayRun,
} from './payroll/payRuns';
export { declareEmp201, payEmp201 } from './payroll/declarations';
export { openPayslip, saveEarlierPay } from './payroll/payslips';
export { createApiKey, revokeApiKey } from './api/keys';
export { api } from './api/api';
export { listPartners, makePartnerKey, savePartner, ssoLink, ssoStart } from './partners/partners';
// "Try as ..." of the public demo. Refuses everywhere else.
export { demoFile, demoNightly, demoStart } from './demo/demo';

// The shared chat. Its server code is the package efunda_chat_functions, pinned to a version in package.json.
export { chatPeople, chatReportToBusiness } from './chat/chat';
export const {
  chatStart, chatCreateGroup, chatManageMembers, chatSend, chatReport, chatListReports, chatModerate, chatResolveReport, chatRetention,
  chatLegalMe, chatLegalRequest, chatLegalHold, chatLegalDecide, chatLegalDownload, chatLegalVerify, chatLegalList, chatAuditList, chatExportMyData,
  chatSupportMe, chatSupportOpen, chatSupportList, chatSupportAgents, chatSupportAction, chatSupportRate, chatSupportReplies,
} = chatFunctions(chatOptions);
