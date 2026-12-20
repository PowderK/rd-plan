import os from 'os';
import path from 'path';

export const app = {
  isPackaged: false,
  getPath: (name: string) => path.join(os.tmpdir(), `rdplan-test-${name}`),
  getAppPath: () => process.cwd(),
  getVersion: () => '1.7.0',
  on: () => {},
  whenReady: async () => {},
};

export const ipcMain = {
  handle: () => {},
  on: () => {},
};

export const dialog = {
  showOpenDialog: async () => ({ canceled: true, filePaths: [] }),
  showSaveDialog: async () => ({ canceled: true }),
  showMessageBox: async () => ({ response: 0 }),
};

export class BrowserWindow {
  static getAllWindows() {
    return [];
  }
}

export default {
  app,
  ipcMain,
  dialog,
  BrowserWindow,
};
