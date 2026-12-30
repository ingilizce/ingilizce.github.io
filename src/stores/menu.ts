/** The game menu: which page of it is open, if any. While it is open, nobody speaks and the keys of the game rest. */
import { create } from 'zustand';

export type MenuPage = 'home' | 'places' | 'words' | 'name' | 'help' | 'fullscreen';

type MenuState = {
  page: MenuPage | null;
  /** The open menu in the page. The scene reads its layout to build the wooden sign. */
  element: HTMLElement | null;
  open: (page?: MenuPage) => void;
  close: () => void;
};

export const useMenu = create<MenuState>((set) => ({
  page: null,
  element: null,
  open: (page = 'home') => set({ page }),
  close: () => set({ page: null }),
}));

export const isMenuOpen = () => useMenu.getState().page !== null;
