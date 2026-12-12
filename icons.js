const paths={
  play:'M6 4.5Q6 2 8.5 3.4l12 7.1q2.35 1.5 0 3l-12 7.1Q6 22 6 19.5Z',
  pause:'M5.5 4h4v16h-4ZM14.5 4h4v16h-4Z',
  prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',close:'M5 5l14 14M5 19L19 5',
  full:'M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5',
  small:'M3 9h6V3m6 0v6h6m0 6h-6v6m-6 0v-6H3',
  share:'M10 13.8a4.6 4.6 0 0 0 6.6 0l3.3-3.3a4.6 4.6 0 0 0-6.5-6.6L11.6 5.7M14 10.2a4.6 4.6 0 0 0-6.6 0l-3.3 3.3a4.6 4.6 0 0 0 6.5 6.6l1.8-1.8',
  hide:'M3 3l18 18M8.7 5.9Q17 3 22 12q-1.4 2.6-3.8 4.3M5.7 7.4Q3.4 9.1 2 12q5.8 9.4 13.6 6M9.6 9.6a3.4 3.4 0 0 0 4.8 4.8',
  keys:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15.5h8',
  mix:'M3 10v4M7.5 6v12M12 2.8v18.4M16.5 7v10M21 9.5v5',
  scene:'M2 5.8Q2 4 4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2ZM2 17l6-6 5 5 3-3 6 6M16 7a1.7 1.7 0 1 0 .01 0Z',
  volume:'M3 9h4l5-4v14l-5-4H3ZM15.5 8a6 6 0 0 1 0 8M18.5 5a10 10 0 0 1 0 14',
  mute:'M3 9h4l5-4v14l-5-4H3ZM16 9l6 6m0-6-6 6',
  rain:'M5 14a4 4 0 0 1 0-8 6 6 0 0 1 11.5 1 4 4 0 1 1 2 7M9 12l-2 5m6-3-2 6m6-5-2 5',
  waves:'M2 7q3-3 6 0t6 0 7 0M2 12q3-3 6 0t6 0 7 0M2 17q3-3 6 0t6 0 7 0',
  rail:'M8 3h8q3 0 3 3v10q0 2-2 2H7q-2 0-2-2V6q0-3 3-3ZM5 11h14M12 3v8M8 15h1m6 0h1M8 18l-3 3m11-3 3 3',
  wind:'M2 8h11a3 3 0 1 0-3-3M2 12h17a2.5 2.5 0 1 1-2.5 2.5M4 16h6a2.5 2.5 0 1 1-2.5 2.5',
  noise:'M3 8v8m4-11v14m5-10v6m5-11v16m4-12v8',
  pink:'M2 12h4l2-6 4 12 3-14 3 8h4',
  brown:'M2 10q5-8 10 0t10 0M2 16q5-8 10 0t10 0',
  bell:'M4 16q2-1 2-7a6 6 0 1 1 12 0q0 6 2 7v1H4ZM10 20q2 3 4 0M12 2V1',
  sun:'M12 7a5 5 0 1 0 .01 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5M18.5 18.5 20 20m0-16-1.5 1.5m-13 13L4 20'
};
export function icon(key){
  return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="'+(['play','pause'].includes(key)?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.58" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[key]+'"/></svg>';
}