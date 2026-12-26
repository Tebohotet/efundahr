import 'models.dart';
import 'paper_kinds.dart';

/// One thing that is still open before somebody can become active and be paid.
class OpenItem {
  const OpenItem(this.text, {required this.forPerson});
  final String text;

  /// True: the person does it. False: an administrator of the business.
  final bool forPerson;
}

const _words = {'missing': 'is missing', 'pending': 'is waiting for a check', 'expired': 'has expired', 'rejected': 'was not accepted'};

/// The same list as `readiness` in functions/src/rules/employee.ts, so that the page changes at once. The server decides.
/// Both are tested with test-vectors/open-items.json. [today] is YYYY-MM-DD.
List<OpenItem> openItems(Employee e, String today) {
  final open = <OpenItem>[];
  void add(bool forPerson, String text) => open.add(OpenItem(text, forPerson: forPerson));
  if (e.text('occupation').isEmpty) add(false, 'Occupation is missing.');
  if (e.text('startDate').isEmpty) add(false, 'Start date is missing.');
  if (!e.hasId) add(true, 'ID or passport number is missing.');
  for (final kind in ['id', if (e.onPassport) 'workPermit', 'contract', 'bankLetter']) {
    var state = e.checks[kind] as String? ?? 'missing';
    final expires = e.checkExpires[kind] as String?;
    if (state == 'verified' && expires != null && expires.compareTo(today) < 0) state = 'expired';
    if (state == 'verified' || state == 'not_needed') continue;
    final label = employeePapers.firstWhere((k) => k.id == kind).label;
    // The business gives the contract; the other papers come from the person.
    add(state != 'pending' && kind != 'contract', '$label ${_words[state] ?? _words['missing']}.');
  }
  switch (e.bankStatus) {
    case 'verified':
      break;
    case 'pending':
      add(false, 'Bank details are waiting for a check.');
    case 'rejected':
      add(true, 'Bank details were not accepted.');
    default:
      add(true, 'Bank details are missing.');
  }
  return open;
}
