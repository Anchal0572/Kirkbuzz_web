import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MessageSquare } from 'lucide-react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { EmptyState } from '../components/EmptyState';
import { MatchCard } from '../components/MatchCard';
import { StatusBadge } from '../components/StatusBadge';
import { MatchSummary } from '../data/mockData';

afterEach(() => {
  cleanup();
});

const SAMPLE_MATCH: MatchSummary = {
  id: 'demo',
  title: 'IND vs AUS - Live T20I',
  series: 'Bilateral T20I Series',
  format: 'T20',
  venue: 'Wankhede Stadium, Mumbai',
  status: 'live',
  teamA: { code: 'IND', name: 'India', score: '142/3', overs: '14.2', color: '#1d4ed8' },
  teamB: { code: 'AUS', name: 'Australia', score: '—', overs: '0.0', color: '#ca8a04' },
  crr: '9.91',
};

describe('UI Components', () => {
  it('StatusBadge renders Live, Upcoming, and Finished labels', () => {
    const { rerender } = render(<StatusBadge status="live" />);
    expect(screen.getByText('Live')).toBeInTheDocument();

    rerender(<StatusBadge status="upcoming" />);
    expect(screen.getByText('Upcoming')).toBeInTheDocument();

    rerender(<StatusBadge status="recent" />);
    expect(screen.getByText('Finished')).toBeInTheDocument();
  });

  it('EmptyState displays title and description', () => {
    render(
      <EmptyState
        icon={<MessageSquare className="h-5 w-5" />}
        title="No messages yet"
        description="Start cheering for your team!"
      />,
    );
    expect(screen.getByText('No messages yet')).toBeInTheDocument();
    expect(screen.getByText('Start cheering for your team!')).toBeInTheDocument();
  });

  it('MatchCard renders team details, score, status, and Match Centre link', () => {
    render(
      <MemoryRouter>
        <MatchCard match={SAMPLE_MATCH} />
      </MemoryRouter>,
    );

    expect(screen.getByText('India')).toBeInTheDocument();
    expect(screen.getByText('Australia')).toBeInTheDocument();
    expect(screen.getByText('142/3')).toBeInTheDocument();
    expect(screen.getByText('(14.2)')).toBeInTheDocument();
    expect(screen.getByText('Live')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/match/demo');
  });
});
