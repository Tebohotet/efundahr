/// Same lists as functions/src/rules/bank.ts and functions/src/bank/layouts.ts. A server test compares them.
const saBanks = [
  'Absa', 'Access Bank', 'African Bank', 'Al Baraka Bank', 'Bank Zero', 'Bidvest Bank', 'Capitec', 'Capitec Business', 'Discovery Bank', 'FNB', 'HBZ Bank',
  'Investec', 'Nedbank', 'Old Mutual', 'Postbank', 'Sasfin', 'Standard Bank', 'TymeBank', 'Other bank',
];

const accountTypes = {'cheque': 'Cheque or current', 'savings': 'Savings'};

/// The file a bank reads.
const bankLayouts = {
  'fnb': 'FNB: Online Banking Enterprise',
  'standardBank': 'Standard Bank: Business Online',
  'absa': 'Absa: Business Integrator Online',
  'capitec': 'Capitec Business',
  'own': 'Another bank: I choose the columns',
  'general': 'A plain list, to pay by hand',
};

const bankColumns = {
  'name': 'Account holder',
  'account': 'Account number',
  'branch': 'Branch code',
  'type': 'Account type (1 current, 2 savings)',
  'amount': 'Amount',
  'theirRef': 'Reference for the employee',
  'ownRef': 'Reference for the business',
  'date': 'Payment date',
  'bank': 'Bank name',
  'empty': 'Empty column',
};

const bankDateFormats = {'YYYYMMDD': '20261231', 'YYYY-MM-DD': '2026-12-31', 'DD-MM-YYYY': '31-12-2026', 'DD/MM/YYYY': '31/12/2026'};
