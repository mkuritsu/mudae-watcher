export function EnvelopeBack() {
  return (
    <svg className="envelope envelope--back" viewBox="0 0 120 80" focusable="false">
      <path d="M8 30 54 3a12 12 0 0 1 12 0l46 27v38a10 10 0 0 1-10 10H18A10 10 0 0 1 8 68z" />
    </svg>
  );
}

export function EnvelopeFront() {
  return (
    <svg className="envelope envelope--front" viewBox="0 0 120 80" focusable="false">
      <path d="M8 30l46 27a12 12 0 0 0 12 0l46-27v38a10 10 0 0 1-10 10H18A10 10 0 0 1 8 68z" />
      <path className="envelope__fold" d="M11 75 47 53M109 75 73 53" />
    </svg>
  );
}
