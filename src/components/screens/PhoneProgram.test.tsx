import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { getProgram, PROGRAM_WEEKS } from '../../domain/programs';
import { PhoneProgram } from './PhoneProgram';

function ouvrir(succes = true) {
  const program = getProgram('ottman', 8);
  const id = program.days[0].exercises[0].id;
  const onSave = vi.fn().mockResolvedValue(succes);
  render(
    <PhoneProgram
      program={program}
      weeks={Array.from({ length: PROGRAM_WEEKS }, (_, i) => i + 1)}
      week={8}
      loads={{ [id]: [30, null, null, null, null, null, null, 0] }}
      durations={{}}
      onWeekChange={vi.fn()}
      onSave={onSave}
      onCopy={vi.fn()}
    />,
  );
  return { id, onSave };
}

describe('Programme sur téléphone', () => {
  it('conserve une charge nulle et réinitialise seulement la semaine affichée', async () => {
    const { id, onSave } = ouvrir();
    fireEvent.click(screen.getByRole('button', { name: /Soulevé de terre roumain/ }));
    expect(screen.getByRole('textbox')).toHaveValue('0');
    fireEvent.click(screen.getByRole('button', { name: 'Revenir à la prescription' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer pour S8' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onSave).toHaveBeenCalledWith({ [id]: [30, null, null, null, null, null, null, null] }, {});
  });
  it('bloque une durée invalide et conserve la saisie après une erreur de stockage', async () => {
    const { onSave } = ouvrir(false);
    fireEvent.click(screen.getByRole('button', { name: /Rameur/ }));
    const input = screen.getByRole('textbox');
    const save = screen.getByRole('button', { name: 'Enregistrer pour S8' });
    fireEvent.change(input, { target: { value: '4,5' } });
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(save).toBeDisabled();
    fireEvent.change(input, { target: { value: '75' } });
    fireEvent.click(save);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Enregistrement impossible'));
    expect(input).toHaveValue('75');
    expect(onSave.mock.calls[0][1]['rameur-pdf'][7]).toBe(75);
  });
});
