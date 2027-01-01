import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:gymmane/catalog/exercise_catalog.dart';
import 'package:gymmane/l10n/l10n.dart';
import 'package:gymmane/models/exercise.dart';
import 'package:gymmane/state/fit_state.dart';
import 'package:gymmane/titan/programs.dart';

// From gymmane-fork: flutter test --no-pub ../titan-react/tools/programs_export_test.dart
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test('export the TITAN seed programs and French exercise catalog', () {
    setAppLanguage('fr');
    final programs = <String, Object>{};
    for (final profile in ['Ottman', 'Laura']) {
      final state = FitState();
      seedTitanPrograms(profile, state: state);
      expect(state.routines, hasLength(8));
      final schedule = {
        for (final plan in state.savedPlans)
          for (final entry in plan.week.entries)
            entry.value: (int.parse(plan.id.split('-p').last), entry.key),
      };
      programs[profile] = [
        for (final routine in state.routines)
          {
            'id': routine.id,
            'name': state.routineTitle(routine),
            'plan': schedule[routine.id]!.$1,
            'day': schedule[routine.id]!.$2,
            'exercises': [
              for (final (:slot, :ex) in state.routineSlots(routine))
                {
                  'id': slot,
                  'name': exerciseName(ex),
                  'notes': routine.exerciseNotes[slot] ?? '',
                  'rest': routine.rest[slot] ?? state.restFor(ex.id),
                  if (state.sidesInRoutine(routine.id, slot)) 'eachSide': true,
                  'muscle': ex.primary,
                  'equipment': t.equipment(ex.equipment),
                  if (ex.art.isNotEmpty) 'art': ex.art,
                  'sets': [
                    for (final set in routine.plan[slot]!)
                      {
                        if (set.reps != null) 'reps': set.reps,
                        if (set.repsMax != null) 'repsMax': set.repsMax,
                        if (set.weightKg != null) 'kg': set.weightKg,
                        if (set.sec != null) 'sec': set.sec,
                        if (set.km != null) 'km': set.km,
                        if (set.kind.name == 'warmup') 'warmup': true,
                        if (set.kind.name != 'normal') 'kind': set.kind.name,
                      },
                  ],
                },
            ],
          },
      ];
      state.dispose();
    }
    final encoder = JsonEncoder.withIndent('  ');
    final output = Directory('../titan-react/src');
    File('${output.path}/programs.seed.json').writeAsStringSync('${encoder.convert(programs)}\n');
    final catalog = {
      for (final ex in kExercises)
        ex.id: [exerciseName(ex), ex.primary, t.equipment(ex.equipment), ex.art, ex.mode],
    };
    File('${output.path}/programs.catalog.json').writeAsStringSync('${jsonEncode(catalog)}\n');
  });
}
