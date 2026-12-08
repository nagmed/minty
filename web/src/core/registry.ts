import type { ModuleManifest, TabManifest } from './types';
import { HomeScreen } from './screens/HomeScreen';

// Таб «Главная» — часть web-shell; табы модулей подхватываются из манифестов.
const homeTab: TabManifest = {
  id: 'home',
  title: 'Главная',
  icon: '🏠',
  order: 0,
  component: HomeScreen,
};

const modules = import.meta.glob('../modules/*/manifest.ts', { eager: true });

export const tabs: TabManifest[] = [
  homeTab,
  ...Object.values(modules).flatMap(
    (mod) => (mod as { default: ModuleManifest }).default.tabs,
  ),
].sort((a, b) => a.order - b.order);
