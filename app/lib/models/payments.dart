import 'jobs.dart';
import 'models.dart';

/// Same lists as functions/src/payments.
const paymentKinds = {'supplier': 'An invoice of a supplier', 'refund': 'A refund', 'other': 'Something else'};
const payeeTypes = {'supplier': 'Supplier', 'person': 'Person who gets money back'};
const bankChecks = {'letter': 'Compared with a bank letter', 'call': 'Called a number we already knew', 'name': 'Small refund: the name matches'};

extension PaymentFields on JobData {
  int get amountCents => (data['amountCents'] as num?)?.round() ?? 0;
  Map<String, dynamic> get bank => map('bank') ?? const {'status': 'missing'};
  String get bankStatus => bank['status'] as String? ?? 'missing';
  List<String> _names(String key) => [for (final f in data[key] as List? ?? const []) '${(f as Map)['name']}'];
  List<String> get fileNames => _names('files');
  List<String> get proofNames => _names('proofs');
}

/// Who sees suppliers and payments, who prepares them, who approves and who makes the bank file.
bool seesPayments(Member me) => me.isAdmin || me.has(Roles.buyer) || me.has(Roles.approver) || me.has(Roles.payroll);
bool seesPayees(Member me) => me.isAdmin || me.has(Roles.buyer) || me.has(Roles.payroll);
bool preparesPayments(Member me) => me.isAdmin || me.has(Roles.buyer);
bool approvesPayments(Member me) => me.isAdmin || me.has(Roles.approver);
bool makesFiles(Member me) => me.isAdmin || me.has(Roles.payroll);
