// ─────────────────────────────────────────────────────────────
//  CREDITS — naam aur social links yahin se badlo
// ─────────────────────────────────────────────────────────────
export const CREDIT = {
  name: 'Kundan Krishan',
  tagline: 'Built by',
  links: {
    x:         'https://x.com/9_kundan_9',
    facebook:  'https://www.facebook.com/kundankrishanofficial',
    instagram: 'https://www.instagram.com/1.kundan.9/',
    youtube:   'https://www.youtube.com/@915trades',
    linkedin:  'https://www.linkedin.com/in/kundan-krishan-491749297/',
    github:    'https://github.com/samhp2020',
  },
};

const ICONS: Record<string,{label:string;path:string}> = {
  x:{label:'X (Twitter)',path:'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z'},
  facebook:{label:'Facebook',path:'M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.413c0-3.025 1.792-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.971H15.83c-1.491 0-1.956.93-1.956 1.886v2.264h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z'},
  instagram:{label:'Instagram',path:'M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849s-.012 3.584-.069 4.849c-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07s-3.585-.012-4.849-.07c-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849s.012-3.584.07-4.849c.149-3.227 1.664-4.771 4.919-4.919C8.416 2.175 8.796 2.163 12 2.163zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12s.014 3.668.072 4.948c.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24s3.668-.014 4.948-.072c4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948s-.014-3.667-.072-4.947c-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z'},
  linkedin:{label:'LinkedIn',path:'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z'},
  github:{label:'GitHub',path:'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12'},
  youtube:{label:'YouTube',path:'M23.498 6.186a3.016 3.016 0 00-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 00.502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 002.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 002.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z'},
};

export function SocialLinks(){
  return <span className="credit-icons">
    {Object.entries(CREDIT.links).map(([k,url])=>{
      const ic=ICONS[k]; if(!ic||!url) return null;
      return <a key={k} href={url} target="_blank" rel="noopener noreferrer" title={`${ic.label} — ${CREDIT.name}`} aria-label={ic.label}>
        <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d={ic.path}/></svg>
      </a>;
    })}
  </span>;
}

export function CreditBadge({onAbout}:{onAbout?:()=>void}){
  return <span className="credit">
    <span className="credit-text">{CREDIT.tagline} {onAbout?<button type="button" className="credit-name" onClick={onAbout} title="About the creator">{CREDIT.name}</button>:<b>{CREDIT.name}</b>}</span>
    <SocialLinks/>
  </span>;
}

const JOURNEY_FOLLOWS=[
  'NIFTY 50, BANK NIFTY and SENSEX',
  'Futures and Options (F&O)',
  'FII and DII activity',
  'Open Interest (OI) and Options Chain',
  'Technical and fundamental analysis',
  'Global economic developments and their impact on Indian markets',
  'RBI policies, inflation, Federal Reserve decisions and macroeconomic indicators',
];
const TERMINAL_AREAS=[
  'Indian market monitoring and analytics',
  'NIFTY, BANK NIFTY and SENSEX tracking',
  'Market heatmaps and sector analysis',
  'FII/DII activity and market breadth',
  'Technical analysis and trading signals',
  'Stock screening and company intelligence',
  'Historical market data and EOD analysis',
  'AI-powered market insights',
  'Zerodha Kite integration',
  'Portfolio and trading management',
];
const INTERESTS=[
  'Artificial Intelligence and Machine Learning',
  'Financial Technology (FinTech)',
  'Desktop Application Development',
  'Financial Market Research',
  'Trading Systems and Market Analytics',
  'Automation and Digital Products',
  'Business Development and Entrepreneurship',
  'Data Analysis and Visualization',
];

export function AboutModal({close}:{close:()=>void}){
  return <div className="modal" onClick={close}>
    <div className="modalbox about-box" role="dialog" aria-modal="true" aria-label={`About ${CREDIT.name}`} onClick={e=>e.stopPropagation()}>
      <div className="about-top">
        <div className="about-avatar" aria-hidden="true">KK</div>
        <div className="about-id">
          <h2>{CREDIT.name}</h2>
          <p>Founder &amp; Creator of RioX Terminal | Entrepreneur | Trader | App Developer | AI Enthusiast</p>
        </div>
        <button className="icon-btn" onClick={close} aria-label="Close">×</button>
      </div>
      <div className="about-social"><SocialLinks/></div>
      <div className="about-scroll">
        <section>
          <h3>About Me</h3>
          <p>Hello! I&rsquo;m {CREDIT.name}, a commerce graduate from the University of Delhi, an entrepreneur, an active participant in the Indian financial markets, and a technology enthusiast passionate about building useful digital products.</p>
          <p>My interests lie at the intersection of finance, technology, artificial intelligence, and entrepreneurship. I believe technology should make complex things simpler, provide better insights, and help people make more informed decisions.</p>
        </section>
        <section>
          <h3>My Journey</h3>
          <p>My journey started with a strong interest in business, finance, and the stock market. Over time, I developed a deeper interest in understanding financial markets, price movements, technical analysis, derivatives, market psychology, and institutional activity.</p>
          <p>As an Indian stock market trader, I actively follow:</p>
          <ul>{JOURNEY_FOLLOWS.map(x=><li key={x}>{x}</li>)}</ul>
          <p>I believe successful trading requires discipline, research, risk management, and continuous learning.</p>
        </section>
        <section>
          <h3>Creator of RioX Terminal</h3>
          <p>RioX Terminal is one of my most ambitious technology projects. I started building it with a vision to create an AI-powered financial market terminal that brings important market information, research, analytics, and trading intelligence together in one place.</p>
          <p>The goal is to make professional-style market research tools more accessible through a modern desktop application. Key areas of development include:</p>
          <ul>{TERMINAL_AREAS.map(x=><li key={x}>{x}</li>)}</ul>
          <p>RioX Terminal represents my interest in combining financial knowledge with software development and artificial intelligence.</p>
        </section>
        <section>
          <h3>App Development</h3>
          <p>I also developed and published an application on the Google Play Store: <b>Labour Attendance</b>. This project reflects my interest in solving practical problems through software and building applications that people can actually use.</p>
          <p>I enjoy exploring new technologies, developing applications, improving user experiences, and turning ideas into working products.</p>
        </section>
        <section>
          <h3>Entrepreneurship &amp; Vision</h3>
          <p>Beyond finance and technology, I have a strong interest in entrepreneurship and business development. I enjoy exploring business opportunities, understanding business models, studying markets, and identifying ways technology can improve existing processes.</p>
          <p>My long-term vision is to build meaningful digital products and businesses that solve real-world problems.</p>
        </section>
        <section>
          <h3>Technology &amp; Interests</h3>
          <ul>{INTERESTS.map(x=><li key={x}>{x}</li>)}</ul>
        </section>
        <section>
          <h3>My Philosophy</h3>
          <p>I believe in learning by building, improving through experience, and thinking beyond conventional limitations. I don&rsquo;t believe great products are created overnight. They are built through experimentation, continuous improvement, problem-solving, and persistence.</p>
          <p className="about-mission">Learn. Build. Innovate. Grow.</p>
        </section>
        <div className="about-sign">
          <b>{CREDIT.name}</b>
          <span>Founder &amp; Creator of RioX Terminal</span>
          <i>Built with curiosity. Driven by innovation.</i>
        </div>
      </div>
    </div>
  </div>;
}
