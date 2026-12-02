// src/components/Logo.jsx — SmartBiz logo mark (blue gradient rounded square + white S)
export default function LogoMark({ size = 36 }) {
  return (
    <svg className="sbz-mark" width={size} height={size} viewBox="0 0 64 64" aria-label="SmartBiz">
      <defs>
        <linearGradient id="sbzg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2bb3f0" />
          <stop offset="1" stopColor="#1273ad" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#sbzg)" />
      <text x="32" y="45" textAnchor="middle" fontFamily="'Plus Jakarta Sans', Arial, sans-serif"
            fontWeight="800" fontSize="38" fill="#fff">S</text>
    </svg>
  )
}
