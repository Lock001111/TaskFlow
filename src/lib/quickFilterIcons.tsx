import React from 'react';
import {
  AlarmClock,
  AlertTriangle,
  BookOpen,
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  Flag,
  Flame,
  Folder,
  Hash,
  Heart,
  Home,
  Layers,
  Send,
  Shield,
  ShoppingBag,
  Sparkles,
  Star,
  Sun,
  Tag,
  Target,
  Trophy,
  Wallet,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export interface QuickFilterIconOption {
  id: string;
  label: string;
  Icon: LucideIcon;
}

export const QUICK_FILTER_ICON_OPTIONS: QuickFilterIconOption[] = [
  { id: 'tag', label: 'Tag', Icon: Tag },
  { id: 'star', label: 'Bintang', Icon: Star },
  { id: 'flame', label: 'Prioritas Panas', Icon: Flame },
  { id: 'zap', label: 'Cepat', Icon: Zap },
  { id: 'briefcase', label: 'Kerja', Icon: Briefcase },
  { id: 'home', label: 'Rumah', Icon: Home },
  { id: 'wallet', label: 'Keuangan', Icon: Wallet },
  { id: 'heart', label: 'Kesehatan', Icon: Heart },
  { id: 'book', label: 'Belajar', Icon: BookOpen },
  { id: 'calendar', label: 'Kalender', Icon: Calendar },
  { id: 'clock', label: 'Waktu', Icon: Clock },
  { id: 'alarm', label: 'Pengingat', Icon: AlarmClock },
  { id: 'alert', label: 'Peringatan', Icon: AlertTriangle },
  { id: 'check', label: 'Selesai', Icon: CheckCircle2 },
  { id: 'sparkles', label: 'Sorotan', Icon: Sparkles },
  { id: 'layers', label: 'Grup', Icon: Layers },
  { id: 'folder', label: 'Folder', Icon: Folder },
  { id: 'hash', label: 'Hashtag', Icon: Hash },
  { id: 'target', label: 'Target', Icon: Target },
  { id: 'trophy', label: 'Pencapaian', Icon: Trophy },
  { id: 'shopping', label: 'Belanja', Icon: ShoppingBag },
  { id: 'wrench', label: 'Teknis', Icon: Wrench },
  { id: 'compass', label: 'Eksplorasi', Icon: Compass },
  { id: 'send', label: 'Kirim', Icon: Send },
  { id: 'shield', label: 'Penting', Icon: Shield },
  { id: 'sun', label: 'Hari Ini', Icon: Sun },
  { id: 'flag', label: 'Bendera', Icon: Flag },
];

const ICON_MAP: Record<string, LucideIcon> = Object.fromEntries(
  QUICK_FILTER_ICON_OPTIONS.map((opt) => [opt.id, opt.Icon])
);

export const QuickFilterIcon: React.FC<{
  name?: string | null;
  className?: string;
  style?: React.CSSProperties;
}> = ({ name, className = 'w-3.5 h-3.5', style }) => {
  if (!name || !ICON_MAP[name]) return null;
  const IconComp = ICON_MAP[name];
  return <IconComp className={className} style={style} aria-hidden="true" />;
};
