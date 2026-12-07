import { Disc3, Headphones, Mic2, Music2, Sparkles } from 'lucide-react';
import SEO from '../components/SEO';

const experiences = [
  { icon: Mic2, title: 'Live music', description: 'Authentic performances designed to feel close, warm and human.' },
  { icon: Sparkles, title: 'Curated atmosphere', description: 'Every event is shaped around mood, energy and memorable visual identity.' },
  { icon: Music2, title: 'Community', description: 'Come as a guest and leave feeling like part of the Marafiki family.' },
];

export default function Sound() {
  return <><SEO title="Our Sound | Marafiki Muziki Live Music" description="Explore the live sessions, signature atmosphere and community experience at Marafiki Muziki events." path="/sound"/><section className="sound-section section-pad sound-page">
    <div className="page-hero"><span className="section-tag">THE MARAFIKI EXPERIENCE</span><h1>Feel every note.<br/><em>Live every moment.</em></h1><p>Live sessions, signature vibes and an intimate setting bring people together through music.</p></div>
    <div className="sound-strip sound-page-highlights"><div><Mic2/><span>Live sessions</span></div><div><Disc3/><span>Signature vibes</span></div><div><Headphones/><span>Immersive sound</span></div></div>
    <div className="experience-grid">{experiences.map(({ icon: Icon, title, description }) => <article key={title}><div className="icon-orb"><Icon/></div><h3>{title}</h3><p>{description}</p></article>)}</div>
  </section></>;
}
