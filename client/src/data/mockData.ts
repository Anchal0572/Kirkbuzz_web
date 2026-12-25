export interface MatchSummary {
  id: string;
  title: string;
  series: string;
  format: 'T20' | 'ODI' | 'TEST';
  status: 'live' | 'upcoming' | 'recent';
  venue: string;
  startTime?: string;
  result?: string;
  teamA: { code: string; name: string; score: string; overs: string; color: string };
  teamB: { code: string; name: string; score: string; overs: string; color: string };
  crr?: string;
  rrr?: string;
}

export interface BallComment {
  id: string;
  over: string;
  outcome: '0' | '1' | '2' | '3' | '4' | '6' | 'W' | 'WD';
  bowler: string;
  batter: string;
  text: string;
}

export const MATCHES: MatchSummary[] = [
  {
    id: 'ind-aus-t20',
    title: 'IND vs AUS',
    series: 'Bilateral T20I Series • 3rd T20I',
    format: 'T20',
    status: 'live',
    venue: 'Wankhede Stadium, Mumbai',
    teamA: { code: 'IND', name: 'India', score: '174/4', overs: '17.2', color: '#2563eb' },
    teamB: { code: 'AUS', name: 'Australia', score: '186/7', overs: '20.0', color: '#eab308' },
    crr: '10.04',
    rrr: '4.88',
  },
  {
    id: 'eng-sa-odi',
    title: 'ENG vs SA',
    series: 'Champions Series • 2nd ODI',
    format: 'ODI',
    status: 'live',
    venue: "Lord's, London",
    teamA: { code: 'ENG', name: 'England', score: '248/6', overs: '41.5', color: '#dc2626' },
    teamB: { code: 'SA', name: 'South Africa', score: 'Yet to bat', overs: '0.0', color: '#16a34a' },
    crr: '5.93',
  },
  {
    id: 'nz-pak-t20',
    title: 'NZ vs PAK',
    series: 'Tri-Nation Cup • Match 4',
    format: 'T20',
    status: 'upcoming',
    venue: 'Eden Park, Auckland',
    startTime: 'Today, 7:30 PM IST',
    teamA: { code: 'NZ', name: 'New Zealand', score: '—', overs: '—', color: '#334155' },
    teamB: { code: 'PAK', name: 'Pakistan', score: '—', overs: '—', color: '#15803d' },
  },
  {
    id: 'wi-sl-odi',
    title: 'WI vs SL',
    series: 'Caribbean Tour • 1st ODI',
    format: 'ODI',
    status: 'upcoming',
    venue: 'Kensington Oval, Barbados',
    startTime: 'Tomorrow, 2:00 PM IST',
    teamA: { code: 'WI', name: 'West Indies', score: '—', overs: '—', color: '#7f1d1d' },
    teamB: { code: 'SL', name: 'Sri Lanka', score: '—', overs: '—', color: '#1d4ed8' },
  },
  {
    id: 'ind-eng-t20',
    title: 'IND vs ENG',
    series: 'Bilateral T20I Series • Final',
    format: 'T20',
    status: 'recent',
    venue: 'Narendra Modi Stadium, Ahmedabad',
    result: 'IND won by 6 wickets',
    teamA: { code: 'IND', name: 'India', score: '198/4', overs: '18.4', color: '#2563eb' },
    teamB: { code: 'ENG', name: 'England', score: '192/8', overs: '20.0', color: '#dc2626' },
  },
];

export const BATTING_STATS = [
  { name: 'Suryakumar Yadav*', runs: 64, balls: 33, fours: 6, sixes: 4, sr: 193.9 },
  { name: 'Hardik Pandya*', runs: 28, balls: 15, fours: 2, sixes: 2, sr: 186.7 },
  { name: 'Virat Kohli', runs: 46, balls: 31, fours: 5, sixes: 1, sr: 148.4 },
  { name: 'Rohit Sharma', runs: 24, balls: 16, fours: 3, sixes: 1, sr: 150.0 },
];

export const BOWLING_STATS = [
  { name: 'Pat Cummins', overs: '3.2', runs: 31, wickets: 2, econ: 9.3 },
  { name: 'Mitchell Starc', overs: '4.0', runs: 42, wickets: 1, econ: 10.5 },
  { name: 'Adam Zampa', overs: '4.0', runs: 35, wickets: 1, econ: 8.75 },
  { name: 'Josh Hazlewood', overs: '4.0', runs: 38, wickets: 0, econ: 9.5 },
];

export const COMMENTARY_FEED: BallComment[] = [
  {
    id: 'c6',
    over: '17.2',
    outcome: '6',
    bowler: 'Pat Cummins',
    batter: 'Suryakumar Yadav',
    text: 'SIX! Trademark pickup flick over fine leg — sails 90m into the crowd!',
  },
  {
    id: 'c5',
    over: '17.1',
    outcome: '1',
    bowler: 'Pat Cummins',
    batter: 'Hardik Pandya',
    text: 'Slower cutter punched cleanly down to long-on for a single.',
  },
  {
    id: 'c4',
    over: '16.6',
    outcome: '4',
    bowler: 'Mitchell Starc',
    batter: 'Suryakumar Yadav',
    text: 'FOUR! Wide yorker squeezed backward of point — lightning outfield!',
  },
  {
    id: 'c3',
    over: '16.5',
    outcome: 'WD',
    bowler: 'Mitchell Starc',
    batter: 'Suryakumar Yadav',
    text: 'Wide called! Strays outside the tramline, extra run to India.',
  },
  {
    id: 'c2',
    over: '16.4',
    outcome: 'W',
    bowler: 'Mitchell Starc',
    batter: 'Rishabh Pant',
    text: 'OUT! Clean bowled by a searing in-swinging yorker! Big moment!',
  },
  {
    id: 'c1',
    over: '16.3',
    outcome: '2',
    bowler: 'Mitchell Starc',
    batter: 'Rishabh Pant',
    text: 'Driven through deep extra cover, quick double taken.',
  },
];

export const PREDICTION_HISTORY = [
  { id: 'p1', match: 'IND vs AUS', over: 'Over 17', pick: '11+ runs', actual: '13 runs', points: 10, status: 'Won' },
  { id: 'p2', match: 'IND vs AUS', over: 'Over 16', pick: '6-10 runs', actual: '12 runs', points: 3, status: 'Close' },
  { id: 'p3', match: 'IND vs AUS', over: 'Over 15', pick: '0-5 runs', actual: '14 runs', points: 0, status: 'Missed' },
  { id: 'p4', match: 'IND vs AUS', over: 'Over 18', pick: '11+ runs', actual: 'Pending', points: 0, status: 'Pending' },
];

export const LEADERBOARD = [
  { rank: 1, name: 'Aarav Sharma', streak: 5, accuracy: '78%', points: 146 },
  { rank: 2, name: 'Priya Verma', streak: 3, accuracy: '72%', points: 132 },
  { rank: 3, name: 'Rohan Mehta', streak: 4, accuracy: '69%', points: 121 },
  { rank: 4, name: 'Anchal Keshri', streak: 2, accuracy: '65%', points: 114 },
  { rank: 5, name: 'Kabir Nair', streak: 1, accuracy: '61%', points: 98 },
];

export const INITIAL_CHAT_MESSAGES = [
  { id: 'm1', user: 'Aarav', text: 'SKY is literally playing in 360° mode tonight! 🔥', time: '10:12 PM', self: false },
  { id: 'm2', user: 'Priya', text: '13 needed off 16 balls — India looks totally in control.', time: '10:13 PM', self: false },
  { id: 'm3', user: 'Rohan', text: 'Starc yorker to Pant was absolute gold though!', time: '10:14 PM', self: false },
];

export const AI_SUGGESTIONS = [
  'What is the current run rate and required rate?',
  'Who is the top scorer in IND vs AUS right now?',
  'Summarize the last completed over.',
  'Which bowler has the best economy rate?',
];
