import 'jobs.dart';
import 'models.dart';
import 'payments.dart';

/// Same list as functions/src/payments/rules.ts.
const contractUnits = {'month': 'Every month', 'trip': 'Every trip', 'job': 'The whole job'};
const _per = {'month': 'a month', 'trip': 'a trip', 'job': 'for the whole job'};

extension ContractFields on JobData {
  String get unit => text('unit');

  /// "R 4 000.00 a month".
  String get priceLine => '${rands(data['priceCents'])} ${_per[unit] ?? ''}';
  String get dates => '${text('startsOn')} to ${text('endsOn')}';

  /// "1 month", "22 trips", "40% of the job".
  String get quantityLine {
    final q = data['quantity'] as num? ?? 0;
    final n = q == q.roundToDouble() ? '${q.round()}' : '$q';
    return unit == 'job' ? '$n% of the job' : '$n $unit${q == 1 ? '' : 's'}';
  }
}

/// Whether finished work can still be sent. The server decides.
bool takesWork(JobData c) => const ['active', 'ended', 'stopped'].contains(c.status);
bool confirmsWork(Member me) => preparesPayments(me);
