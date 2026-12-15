export interface ServiceDurationInfo {
  days: number;
  hours: number;
  label: string;
  shortLabel: string;
  isFinished: boolean;
}

/**
 * Calculates how many days/hours a service ticket took (createdAt -> completedAt/deliveredAt)
 * or how long it has been running if still in progress.
 */
export function computeServiceDuration(
  createdAt?: string | Date | null,
  completedAt?: string | Date | null,
  deliveredAt?: string | Date | null,
  status?: string | null
): ServiceDurationInfo {
  const start = createdAt ? new Date(createdAt) : null;
  if (!start || Number.isNaN(start.getTime())) {
    return {
      days: 0,
      hours: 0,
      label: '—',
      shortLabel: '—',
      isFinished: false,
    };
  }

  const finishedRef = completedAt || deliveredAt || null;
  const isFinished =
    Boolean(finishedRef) || status === 'Completed' || status === 'Delivered';
  const end = finishedRef ? new Date(finishedRef) : new Date();
  const diffMs = Math.max(0, end.getTime() - start.getTime());

  const totalMinutes = Math.floor(diffMs / 60000);
  const totalHours = Math.floor(diffMs / 3600000);
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;

  let coreText = '';
  if (days >= 1) {
    coreText =
      remHours > 0
        ? `${days} ${days === 1 ? 'Day' : 'Days'} ${remHours}h`
        : `${days} ${days === 1 ? 'Day' : 'Days'}`;
  } else if (totalHours >= 1) {
    coreText = `Same Day (${totalHours}h ${totalMinutes % 60}m)`;
  } else {
    coreText = `Same Day (${Math.max(1, totalMinutes)}m)`;
  }

  const shortText =
    days >= 1 ? `${days}d ${remHours > 0 ? `${remHours}h` : ''}`.trim() : 'Same Day';

  if (status === 'Cancelled') {
    return {
      days,
      hours: totalHours,
      label: `Cancelled after ${shortText}`,
      shortLabel: 'Cancelled',
      isFinished: true,
    };
  }

  return {
    days,
    hours: totalHours,
    label: isFinished ? coreText : `${coreText} (Running)`,
    shortLabel: isFinished ? shortText : `${shortText} running`,
    isFinished,
  };
}
