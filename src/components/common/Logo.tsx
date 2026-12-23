import logo from '@/assets/pu-mess-logo.webp';
import { APP_NAME } from '@/lib/constants';

/** Same file as the intro curtain, so it is already downloaded. Set the height with `className`. */
export function Logo({ className }: { className: string }) {
  return <img src={logo} alt={APP_NAME} width={320} height={214} className={className} />;
}
