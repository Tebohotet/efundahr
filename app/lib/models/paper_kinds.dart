import 'package:efunda_docs/efunda_docs.dart';

/// The papers an employee can have. Same list as EMPLOYEE_PAPERS in functions/src/rules/papers.ts (a test there
/// compares the two).
const employeePapers = [
  DocKind('id', 'ID or passport', hint: 'Smart ID card (both sides), green ID book or passport'),
  DocKind('workPermit', 'Work permit or visa', expires: true, hint: 'Only for people on a passport'),
  DocKind('contract', 'Signed contract', hint: 'All pages, signed by both sides'),
  DocKind('bankLetter', 'Bank confirmation letter', hint: 'From the bank, with a stamp or barcode'),
  DocKind('taxLetter', 'SARS tax number letter', hint: 'Optional'),
  DocKind('address', 'Proof of address', hint: 'Optional'),
  DocKind('qualification', 'Qualification', hint: 'Optional'),
];
