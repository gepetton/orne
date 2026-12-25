const shapes = {
  chat: 'M7.9 20A9 9 0 1 0 4 16.1L2 22Z',
  send: 'M12 19V5M5 12l7-7 7 7',
  down: 'M12 5v14M19 12l-7 7-7-7',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
}

export function ChatIcon({ name, className = '' }: { name: keyof typeof shapes; className?: string }) {
  return <svg className={`ob-icon ${className}`.trim()} viewBox="0 0 24 24" strokeWidth={name === 'more' ? 3 : 1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={shapes[name]} /></svg>
}
