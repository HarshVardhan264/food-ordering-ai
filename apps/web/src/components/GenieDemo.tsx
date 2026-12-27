import { useEffect, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import dish from '@/assets/chilli-garlic.webp';
import { DishArt } from './DishArt';

export function Mark() {
  return <svg viewBox="0 0 34 29" aria-hidden="true" className="brand-sprig" fill="currentColor">
    <path d="M4 26C4 15 6 6 21 1C20 13 14 19 8 21L15 9Q7 18 4 26ZM7 25Q18 11 33 16C30 22 20 29 11 26Q17 22 24 20Q14 21 7 25Z"/>
  </svg>;
}

const frames = [
  { title: 'Craving', text: '“Something spicy!”' },
  { title: 'Genie’s pick', text: 'Chilli garlic noodles' },
  { title: 'Cart preview', text: '1 × Noodles · ₹240' }
];

export function GenieDemo() {
  const [frame, setFrame] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  useEffect(() => {
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(Boolean(motion?.matches));
    motion?.addEventListener('change', update);
    return () => motion?.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (paused || reduced) return;
    const id = window.setTimeout(() => setFrame((frame + 1) % frames.length), 3500);
    return () => window.clearTimeout(id);
  }, [frame, paused, reduced]);
  const [failed,setFailed] = useState(false);
  const { title, text } = frames[frame];
  return <figure data-step={frame} className={'genie-demo' + (paused ? ' paused' : '')} aria-label="Genie ordering example">
    <div className="skillet">
      {failed ? <div className="cover alternate"><DishArt cuisine="Chinese"/></div> :
        <img className="hero-dish" width="1254" height="1254" src={dish} alt="Chilli garlic noodles with spring onions and fresh herbs in an iron skillet" onError={()=>setFailed(true)}/>}
      {!failed && <div className="vapour" aria-hidden="true"><i/><i/><i/></div>}
    </div>
    <figcaption className="story">
      <span className="sr-only">Example only. For a spicy meal Genie suggests chilli garlic noodles, then previews one bowl for ₹240. Nothing is added to your cart.</span>
      <div aria-hidden="true" className="story-content" key={frame}>
        <small>Demo · {title}</small><b>{text}</b>
      </div>
      <div className="story-dots">{frames.map((item,i) => <button key={item.title} type="button" aria-label={item.title + ' example: ' + item.text} aria-pressed={i===frame} onClick={()=>{setFrame(i);setPaused(true);}} />)}</div>
      {!reduced && <button type="button" className="play-toggle" aria-label={paused?'Play example':'Pause example'} onClick={()=>setPaused(!paused)}>
      {paused?<Play size={15} fill="currentColor"/>:<Pause size={15} fill="currentColor"/>}
      </button>}
    </figcaption>
  </figure>;
}
