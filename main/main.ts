import { app, BrowserWindow, ipcMain, dialog, session, nativeImage, Menu, MenuItemConstructorOptions } from 'electron';
import path from 'path';
import url from 'url';
import fs from 'fs';
import os from 'os';
import { execSync } from 'child_process';
import { initializeDatabaseManager, DatabaseAdapter, createDatabaseBackup, listDatabaseBackups, getSummaryForBackup, restoreDatabaseFromBackup, previewDutyRosterImport, getDatabaseManager, importFromBackup } from './database-manager';
import { getUpdateManager, getCurrentVersion, performUpdate } from './update-manager';
import { initializeAuthService, getAuthService } from './auth-service';

// Check Dev-Mode: --dev CLI flag oder RD_PLAN_DEV_MODE Environment-Variable
const isDevMode = process.argv.includes('--dev') || process.env.RD_PLAN_DEV_MODE === 'true';
if (isDevMode) {
    console.log('[RD-Plan] 🔓 DEV MODE AKTIV - Authentifizierung deaktiviert');
}

// Setze den App-Namen für die Taskleiste/Dock
app.setName('RD-Plan');

// Erstelle das App-Icon
const iconPath = path.join(__dirname, '../media/Icon.icns');
const appIcon = nativeImage.createFromPath(iconPath);
if (!appIcon.isEmpty()) {
    app.dock?.setIcon(appIcon);
}

let databaseAdapter: DatabaseAdapter | null = null;
let mainWindow: BrowserWindow | null = null;
let splashWindow: BrowserWindow | null = null;
let splashStartTime: number = 0;
let settingsWindow: BrowserWindow | null = null;
let personnelWindow: BrowserWindow | null = null;
let addPersonWindow: BrowserWindow | null = null;
let editPersonWindow: BrowserWindow | null = null;
let confirmDeleteWindow: BrowserWindow | null = null;
let dutyRosterWindow: BrowserWindow | null = null;
let azubiWindow: BrowserWindow | null = null;
let itwWindow: BrowserWindow | null = null;
let vehiclesWindow: BrowserWindow | null = null;
let addRtwWindow: BrowserWindow | null = null;
let addNefWindow: BrowserWindow | null = null;

function buildAdminMenuTemplate(): MenuItemConstructorOptions[] {
    const template: MenuItemConstructorOptions[] = [];

    if (process.platform === 'darwin') {
        template.push({
            label: app.name,
            submenu: [
                { role: 'about' },
                { type: 'separator' },
                { role: 'services' },
                { type: 'separator' },
                { role: 'hide' },
                { role: 'hideOthers' },
                { role: 'unhide' },
                { type: 'separator' },
                { role: 'quit' }
            ]
        });
    }

    template.push(
        {
            label: 'Datei',
            submenu: [process.platform === 'darwin' ? { role: 'close' } : { role: 'quit' }]
        },
        {
            label: 'Bearbeiten',
            submenu: [
                { role: 'undo' },
                { role: 'redo' },
                { type: 'separator' },
                { role: 'cut' },
                { role: 'copy' },
                { role: 'paste' },
                { role: 'delete' },
                { role: 'selectAll' }
            ]
        },
        {
            label: 'Ansicht',
            submenu: [
                { role: 'reload' },
                { role: 'forceReload' },
                { role: 'toggleDevTools' },
                { type: 'separator' },
                { role: 'resetZoom' },
                { role: 'zoomIn' },
                { role: 'zoomOut' },
                { type: 'separator' },
                { role: 'togglefullscreen' }
            ]
        },
        {
            label: 'Fenster',
            submenu: process.platform === 'darwin'
                ? [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }]
                : [{ role: 'minimize' }, { role: 'close' }]
        }
    );

    return template;
}

function buildReducedMacMenuTemplate(): MenuItemConstructorOptions[] {
    return [
        {
            label: app.name,
            submenu: [
                { role: 'about' },
                { type: 'separator' },
                { role: 'hide' },
                { role: 'hideOthers' },
                { role: 'unhide' },
                { type: 'separator' },
                { role: 'quit' }
            ]
        },
        {
            label: 'Fenster',
            submenu: [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }]
        }
    ];
}

async function isCurrentUserAdmin(): Promise<boolean> {
    if (isDevMode) return true;

    try {
        const authService = getAuthService();
        const currentUser = authService.getCurrentUser();
        if (!currentUser || currentUser.roleId == null) return false;

        const adapter = await ensureDatabaseAdapter();
        try {
            const roles = await adapter.getRoles();
            if (Array.isArray(roles) && roles.length > 0) {
                const role = roles.find((r: any) => Number(r?.id) === Number(currentUser.roleId));
                return String(role?.name || '').trim().toLowerCase() === 'administrator';
            }
        } catch (e) {
            console.error('[isCurrentUserAdmin] Error reading roles from table:', e);
        }

        const rolesData = await adapter.getSetting('roles');
        if (!rolesData) return false;

        const roles = JSON.parse(rolesData);
        const role = Array.isArray(roles) ? roles.find((r: any) => Number(r?.id) === Number(currentUser.roleId)) : null;
        return String(role?.name || '').trim().toLowerCase() === 'administrator';
    } catch {
        return false;
    }
}

async function applyRoleBasedMenuVisibility() {
    const admin = await isCurrentUserAdmin();

    if (process.platform === 'darwin') {
        const template = admin ? buildAdminMenuTemplate() : buildReducedMacMenuTemplate();
        const menu = Menu.buildFromTemplate(template);
        Menu.setApplicationMenu(menu);

        BrowserWindow.getAllWindows().forEach(w => {
            try {
                w.setMenuBarVisibility(true);
                w.setAutoHideMenuBar(false);
            } catch { }
        });
        return;
    }

    // Windows & Linux:
    // Die Menüleiste darf NUR am Hauptfenster (oder als App-Menü) hängen – NIEMALS an Dialog-/Editorfenstern!
    // Auf Windows führt ein Menü oder autoHideMenuBar: true auf Dialogfenstern dazu,
    // dass nach Alt+Tab (Wechsel zu Excel/Word und zurück) der Alt-Tastendruck das Menü fokussiert
    // und Textfelder (Inputs wie H-Nummer) keine Eingaben mehr annehmen.
    if (admin) {
        const menu = Menu.buildFromTemplate(buildAdminMenuTemplate());
        Menu.setApplicationMenu(menu);
        if (mainWindow && !mainWindow.isDestroyed()) {
            try {
                mainWindow.setMenu(menu);
                mainWindow.setAutoHideMenuBar(false);
                mainWindow.setMenuBarVisibility(true);
            } catch { }
        }
    } else {
        Menu.setApplicationMenu(null);
        if (mainWindow && !mainWindow.isDestroyed()) {
            try {
                mainWindow.setMenu(null);
                mainWindow.setAutoHideMenuBar(false);
                mainWindow.setMenuBarVisibility(false);
            } catch { }
        }
    }

    // Alle Sub- und Dialogfenster konsequent von Menüleisten und autoHideMenuBar befreien
    BrowserWindow.getAllWindows().forEach(w => {
        if (w !== mainWindow) {
            try {
                w.removeMenu();
                w.setMenu(null);
                w.setAutoHideMenuBar(false);
                w.setMenuBarVisibility(false);
            } catch { }
        }
    });
}

// Debouncing für duty-roster-Updates (verhindert zu viele Broadcasts bei schnellen Änderungen)
let dutyRosterUpdateTimeout: NodeJS.Timeout | null = null;
function notifyDutyRosterUpdate() {
    if (dutyRosterUpdateTimeout) {
        clearTimeout(dutyRosterUpdateTimeout);
    }
    dutyRosterUpdateTimeout = setTimeout(() => {
        BrowserWindow.getAllWindows().forEach(w => {
            try {
                w.webContents.send('duty-roster-updated');
            } catch { }
        });
        dutyRosterUpdateTimeout = null;
    }, 300); // 300ms Debounce
}

// --- Setup helpers ---
function getDbConfigPath() {
    const userData = app.getPath('userData');
    return path.join(userData, 'db-config.json');
}

function getGlobalDbConfigPath(): string | null {
    try {
        const portableDir = process.env.PORTABLE_EXECUTABLE_DIR;
        const baseDir = (portableDir && portableDir.trim()) ? portableDir : path.dirname(app.getPath('exe'));
        const p = path.join(baseDir, 'db-config.json');
        return fs.existsSync(p) ? p : null;
    } catch {
        return null;
    }
}

function readDbDirFromConfigFile(cfgPath: string): string | null {
    try {
        const raw = fs.readFileSync(cfgPath, 'utf-8');
        const json = JSON.parse(raw || '{}');
        const dir = (json && typeof json.dbDir === 'string') ? json.dbDir.trim() : '';
        return dir || null;
    } catch {
        return null;
    }
}

function hasDbConfig(): boolean {
    try {
        const configPath = getDbConfigPath();
        if (fs.existsSync(configPath)) {
            return true;
        }

        // Automatisch Standard-Konfiguration erstellen, wenn nicht vorhanden
        const defaultDbDir = suggestDefaultDbDir();
        const userData = app.getPath('userData');

        try {
            fs.mkdirSync(userData, { recursive: true });
            fs.writeFileSync(configPath, JSON.stringify({ dbDir: defaultDbDir }, null, 2), 'utf-8');

            // Auch die globale Konfiguration erstellen (neben der Exe)
            const result = writeGlobalDbConfig(defaultDbDir);

            return true;
        } catch (e) {
            return false;
        }
    } catch {
        return false;
    }
}

function writeGlobalDbConfig(dbDir: string): { success: boolean; path?: string; message?: string } {
    try {
        const portableDir = process.env.PORTABLE_EXECUTABLE_DIR;
        const baseDir = (portableDir && portableDir.trim()) ? portableDir : path.dirname(app.getPath('exe'));
        const p = path.join(baseDir, 'db-config.json');
        const payload = { dbDir } as any;
        try { fs.mkdirSync(baseDir, { recursive: true }); } catch { }
        fs.writeFileSync(p, JSON.stringify(payload, null, 2), 'utf-8');
        return { success: true, path: p };
    } catch (e: any) {
        return { success: false, message: e?.message || String(e) };
    }
}

function suggestDefaultDbDir(): string {
    const portableDir = process.env.PORTABLE_EXECUTABLE_DIR;
    if (portableDir && portableDir.trim()) return path.join(portableDir, 'DB');
    const exeDir = path.dirname(app.getPath('exe'));
    return path.join(exeDir, 'DB');
}

let setupWindow: BrowserWindow | null = null;
function openSetupWizard() {
    setupWindow = new BrowserWindow({
        width: 720,
        height: 500,
        resizable: false,
        acceptFirstMouse: true,
        icon: path.join(__dirname, '../media/Icon.icns'),
        webPreferences: {
            preload: path.join(__dirname, '../preload.js'),
            nodeIntegration: false,
            contextIsolation: true
        }
    });
    const filePath = path.join(__dirname, '../renderer/setup.html');
    setupWindow.loadFile(filePath);
    setupWindow.on('closed', () => { setupWindow = null; });
}

// Helper function to ensure database is initialized
async function ensureDatabaseAdapter(): Promise<DatabaseAdapter> {
    if (!databaseAdapter) {
        databaseAdapter = await initializeDatabaseManager();
    }
    return databaseAdapter;
}

// Ensure Admin-Rolle and Admin-Person exist
async function ensureAdminRoleAndUser(adapter: DatabaseAdapter): Promise<void> {
    const mapLegacyRoleToRow = (role: any) => ({
        id: role.id || null,
        name: role.name,
        description: role.description || '',
        canEditPersonnel: role.permissions?.personal === 'write' ? 1 : 0,
        canEditVehicles: role.permissions?.fahrzeuge === 'write' ? 1 : 0,
        canEditSettings: role.permissions?.einstellungen === 'write' ? 1 : 0,
        canEditRoster: role.permissions?.einteilung === 'write' || role.permissions?.dienstplan === 'write' ? 1 : 0,
        canViewReports: ['read', 'read_all', 'write'].includes(role.permissions?.werte) ? 1 : 0,
        canExportData: role.permissions?.werte === 'write' ? 1 : 0,
        canManageUsers: role.permissions?.personal === 'write' || role.permissions?.einstellungen === 'write' ? 1 : 0,
        sort: role.sort || role.id || 0
    });

    const getRolesFromSettings = async () => {
        const settingsValue = await adapter.getSetting('roles');
        if (!settingsValue) return [];
        try {
            const parsed = JSON.parse(settingsValue);
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            console.error('[ensureAdminRoleAndUser] Error parsing roles:', e);
            return [];
        }
    };

    const getAdminRole = (roles: any[]) => roles.find((r: any) => String(r?.name).trim().toLowerCase() === 'administrator');

    try {
        let rolesFromTable: any[] = [];
        try {
            rolesFromTable = await adapter.getRoles();
        } catch (e) {
            console.error('[ensureAdminRoleAndUser] Error reading roles from table:', e);
            rolesFromTable = [];
        }

        if (!Array.isArray(rolesFromTable) || rolesFromTable.length === 0) {
            const legacyRoles = await getRolesFromSettings();
            if (legacyRoles.length > 0) {
                for (const legacyRole of legacyRoles) {
                    await adapter.addRole(mapLegacyRoleToRow(legacyRole));
                }
                rolesFromTable = await adapter.getRoles();
            }
        }

        let adminRole = getAdminRole(rolesFromTable);

        if (!adminRole) {
            const legacyRoles = await getRolesFromSettings();
            if (legacyRoles.length > 0) {
                for (const legacyRole of legacyRoles) {
                    await adapter.addRole(mapLegacyRoleToRow(legacyRole));
                }
                rolesFromTable = await adapter.getRoles();
                adminRole = getAdminRole(rolesFromTable);
            }
        }

        if (!adminRole) {
            const newAdminRole = {
                id: null,
                name: 'Administrator',
                description: 'Volle Rechte für alle Bereiche',
                canEditPersonnel: 1,
                canEditVehicles: 1,
                canEditSettings: 1,
                canEditRoster: 1,
                canViewReports: 1,
                canExportData: 1,
                canManageUsers: 1,
                sort: 1
            };
            await adapter.addRole(newAdminRole);
            rolesFromTable = await adapter.getRoles();
            adminRole = getAdminRole(rolesFromTable) || rolesFromTable[0];
            console.log('[ensureAdminRoleAndUser] ✓ Admin-Rolle erstellt');
        }

        if (!adminRole) {
            throw new Error('Admin role could not be created or found');
        }

        const allPersonnel = await adapter.getPersonnel();
        const hasAdminUser = allPersonnel.some((p: any) => p.roleId && Number(p.roleId) === Number(adminRole.id));

        if (hasAdminUser) {
            console.log('[ensureAdminRoleAndUser] ✓ Administrator-Benutzer bereits vorhanden');
            return;
        }

        const adminPerson = allPersonnel.find((p: any) => p.personnelNumber === 'admin');

        if (!adminPerson) {
            await adapter.addPersonnel({
                name: 'Administrator',
                vorname: 'System',
                teilzeit: 100,
                fahrzeugfuehrer: 0,
                fahrzeugfuehrerHLFB: 0,
                nef: 0,
                itwMaschinist: 0,
                itwFahrzeugfuehrer: 0,
                sort: 0,
                personnelNumber: 'admin',
                roleId: adminRole.id
            });
            console.log('[ensureAdminRoleAndUser] ✓ Admin-Person erstellt (Personalnummer: admin)');
        } else if (!adminPerson.roleId || Number(adminPerson.roleId) !== Number(adminRole.id)) {
            await adapter.updatePersonnel({
                ...adminPerson,
                roleId: adminRole.id
            });
            console.log('[ensureAdminRoleAndUser] ✓ Admin-Person aktualisiert');
        }
    } catch (error) {
        console.error('[ensureAdminRoleAndUser] Fehler:', error);
    }
}

// Print renderer logs forwarded via preload
ipcMain.on('renderer-log', (_event, { level, args }) => {
    try {
        const payload = Array.isArray(args) ? args.join(' ') : String(args);
        console.log(`[Renderer ${level}]`, payload);
    } catch (e) {
        console.error('[Main] Error handling renderer log', e);
    }
});

// Clear duty roster for year/month
ipcMain.handle('clear-duty-roster-year', async (_event, year: number) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.clearDutyRosterForYear(year);
    notifyDutyRosterUpdate();
    return true;
});
ipcMain.handle('clear-duty-roster-month', async (_event, year: number, month: number) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.clearDutyRosterForMonth(year, month);
    notifyDutyRosterUpdate();
    return true;
});

async function createWindow(showImmediately: boolean = false) {
    databaseAdapter = await ensureDatabaseAdapter();

    // Initialisiere Auth-Service nur falls noch nicht geschehen
    try {
        getAuthService();
    } catch {
        initializeAuthService(databaseAdapter);
    }

    // Erstelle Admin-Rolle und Admin-Person falls nicht vorhanden
    await ensureAdminRoleAndUser(databaseAdapter);

    mainWindow = new BrowserWindow({
        width: 1280,
        height: 800,
        show: false, // Nicht sofort anzeigen (wird gesteuert via ready-to-show)
        acceptFirstMouse: true,
        icon: path.join(__dirname, '../media/Icon.icns'),
        webPreferences: {
            preload: path.join(__dirname, '../preload.js'),
            nodeIntegration: false,
            contextIsolation: true
        }
    });

    mainWindow.on('focus', () => {
        try {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.focus();
            }
        } catch { }
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });

    await applyRoleBasedMenuVisibility();

    if (isDevMode) {
        mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
        mainWindow.webContents.openDevTools();
    } else {
        const filePath = path.join(__dirname, '../renderer/index.html');
        mainWindow.loadFile(filePath);
    }

    // Wenn Hauptfenster bereit ist: Splash schließen, Hauptfenster zeigen
    mainWindow.once('ready-to-show', () => {
        if (showImmediately) {
            if (splashWindow && !splashWindow.isDestroyed()) {
                splashWindow.close();
                splashWindow = null;
            }
            mainWindow?.show();
            mainWindow?.focus();
        } else {
            // Berechne wie lange der Splash bereits angezeigt wurde
            const elapsed = Date.now() - splashStartTime;
            const minDisplayTime = 6000; // Mindestens 6 Sekunden (Animation 5.29s + Fade 0.5s + Puffer)
            const remainingTime = Math.max(0, minDisplayTime - elapsed);

            setTimeout(() => {
                if (splashWindow && !splashWindow.isDestroyed()) {
                    splashWindow.close();
                    splashWindow = null;
                }
                mainWindow?.show();
                mainWindow?.focus();
            }, remainingTime);
        }
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

function createSplashScreen() {
    splashStartTime = Date.now(); // Zeitstempel merken

    splashWindow = new BrowserWindow({
        width: 500,
        height: 600,
        frame: false,
        transparent: true,
        alwaysOnTop: true,
        resizable: false,
        icon: path.join(__dirname, '../media/Icon.icns'),
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, '../preload.js')
        }
    });

    splashWindow.loadFile(path.join(__dirname, '../splash.html'));
    splashWindow.center();

    splashWindow.on('closed', () => {
        splashWindow = null;
    });
}

// Hilfsfunktion für Splash Screen Updates
function updateSplashStatus(message: string, details?: string) {
    if (splashWindow && !splashWindow.isDestroyed()) {
        splashWindow.webContents.send('splash-status', { message, details });
    }
}

// (instrumentation removed) global startup logging and handlers were removed

// System Info handlers
ipcMain.handle('get-system-username', async () => {
    try {
        // Verwende whoami-Befehl (funktioniert auf Windows, macOS und Linux)
        let username = execSync('whoami', { encoding: 'utf-8' }).trim();

        // Bei Windows-Rechnern Format "COMPUTERNAME\Username" -> nur Username extrahieren
        if (username.includes('\\')) {
            username = username.split('\\')[1];
        }

        return username;
    } catch (e) {
        return 'Unbekannt';
    }
});

// Auth handlers
ipcMain.handle('auth-is-dev-mode', async () => {
    return isDevMode;
});

ipcMain.handle('auth-login', async (_event, personnelNumber: string) => {
    try {
        const authService = getAuthService();
        const result = await authService.login(personnelNumber);
        if (result?.success) {
            await applyRoleBasedMenuVisibility();
            if (result.session?.roleName?.toLowerCase() === 'administrator') {
                void getDatabaseManager().syncAdminLocalBackupMirror().catch((err: any) =>
                    console.warn('[Main] Admin-Backup-Spiegel Fehler:', err)
                );
            }
        }
        return result;
    } catch (error: any) {
        return { success: false, error: error.message || 'Login fehlgeschlagen' };
    }
});

ipcMain.handle('auth-logout', async () => {
    try {
        const authService = getAuthService();
        authService.logout();
        await applyRoleBasedMenuVisibility();
        return { success: true };
    } catch (error: any) {
        return { success: false, error: error.message };
    }
});

ipcMain.handle('auth-get-current-user', async () => {
    try {
        const authService = getAuthService();
        return authService.getCurrentUser();
    } catch (error) {
        return null;
    }
});

ipcMain.handle('auth-check-permission', async (_event, area: string, level: 'read' | 'write') => {
    try {
        const authService = getAuthService();
        return authService.checkPermission(area, level);
    } catch (error) {
        return false;
    }
});

// Settings handlers
ipcMain.handle('get-setting', async (_event, key: string) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getSetting(key);
});

ipcMain.handle('get-roles', async () => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getRoles();
});

ipcMain.handle('save-roles', async (_event, roles: any[]) => {
    const auth = getAuthService();
    auth.requirePermission('einstellungen', 'write');

    const adapter = await ensureDatabaseAdapter();
    const savedRoles = await adapter.saveRoles(roles);

    try {
        await adapter.setSetting('roles', JSON.stringify(roles));
        await auth.refreshCurrentSession();
        await applyRoleBasedMenuVisibility();
        BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('settings-updated'); } catch { } });
    } catch (e) {
        console.warn('[Main] Warning: Could not update legacy roles setting after saving roles:', e);
    }

    return savedRoles;
});

ipcMain.handle('set-setting', async (_event, key: string, value: string) => {
    try {
        const auth = getAuthService();

        // Unterschiedliche Berechtigungen je nach Setting-Key
        if (key.startsWith('roster_released_')) {
            // Monatsfreigabe gehört zu einteilung:write
            auth.requirePermission('einteilung', 'write');
        } else if (['year', 'rescueStation', 'department'].includes(key)) {
            // UI-State Parameter dürfen von jedem geändert werden, der die App nutzt
            // Ggf. könnte man hier prüfen, ob der User eingeloggt ist, aber auth-check ist implizit
        } else if (key === 'itw_phase_dept_overrides') {
            // ITW-Planer (write_all auf itw_vorplanung bzw. itw) oder Administrator
            const user = auth.getCurrentUser();
            const isAppAdmin = (auth as any).isDevMode?.() || user?.roleName?.toLowerCase() === 'administrator';
            const itwPerm = isAppAdmin ? 'write_all' : (user?.permissions?.itw_vorplanung || user?.permissions?.itw || 'none');
            if (!isAppAdmin && itwPerm !== 'write_all') {
                throw new Error('PERMISSION_DENIED: Nur ITW-Planer dürfen Phasen-Zuordnungen manuell ändern.');
            }
        } else {
            // Alle anderen Settings benötigen einstellungen:write
            auth.requirePermission('einstellungen', 'write');
        }

        const adapter = await ensureDatabaseAdapter();
        await adapter.setSetting(key, value);

        if (key === 'roles') {
            await auth.refreshCurrentSession();
            await applyRoleBasedMenuVisibility();
            BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('settings-updated'); } catch { } });
        } else if (key === 'itw_phase_dept_overrides') {
            BrowserWindow.getAllWindows().forEach(w => { 
                try { 
                    w.webContents.send('settings-updated'); 
                    w.webContents.send('itw-updated');
                } catch { } 
            });
        }

        return true;
    } catch (e: any) {
        console.warn(`[Main] Warning: Could not set setting ${key}:`, e.message);
        return false;
    }
});

// Personnel handlers
ipcMain.handle('get-personnel', async (_event, includeInactive?: boolean, department?: string) => {
    const auth = getAuthService();
    const user = auth.getCurrentUser();
    const adapter = await ensureDatabaseAdapter();
    
    let targetDept: string | undefined = user?.assignedDepartment === 'all' ? undefined : user?.assignedDepartment;
    if (department === 'all') {
        targetDept = undefined;
    } else if (department) {
        targetDept = department;
    }

    return await adapter.getPersonnel(!!includeInactive, undefined, targetDept);
});

ipcMain.handle('get-unique-departments', async () => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getUniqueDepartments();
});

ipcMain.handle('get-personnel-list', async (_event, includeInactive?: boolean, date?: string, department?: string, ignoreStartDate?: boolean) => {
    const auth = getAuthService();
    const user = auth.getCurrentUser();
    const adapter = await ensureDatabaseAdapter();

    let targetDept = user?.assignedDepartment;
    if (targetDept === 'all' && department) {
        targetDept = department;
    }

    return await adapter.getPersonnel(!!includeInactive, date, targetDept, !!ignoreStartDate);
});

ipcMain.handle('add-personnel', async (_event, person: any) => {
    const auth = getAuthService();
    auth.requirePermission('personal', 'write');
    const adapter = await ensureDatabaseAdapter();
    await adapter.addPersonnel(person);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('personnel-updated'); } catch { } });
    return true;
});

ipcMain.handle('update-personnel', async (_event, person: any) => {
    const auth = getAuthService();
    auth.requirePermission('personal', 'write');
    const adapter = await ensureDatabaseAdapter();
    await adapter.updatePersonnel(person);
    await auth.refreshCurrentSession();
    await applyRoleBasedMenuVisibility();
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('personnel-updated'); } catch { } });
    return true;
});

ipcMain.handle('delete-personnel', async (_event, id: number) => {
    const auth = getAuthService();
    auth.requirePermission('personal', 'write');
    const adapter = await ensureDatabaseAdapter();
    await adapter.deletePersonnel(id);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('personnel-updated'); } catch { } });
    return true;
});

// Set active/inactive (soft hide)
ipcMain.handle('set-person-active', async (_event, id: number, active: boolean) => {
    const auth = getAuthService();
    auth.requirePermission('personal', 'write');
    const adapter = await ensureDatabaseAdapter();
    await adapter.setPersonnelActive(id, !!active);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('personnel-updated'); } catch { } });
    return true;
});

ipcMain.handle('update-personnel-order', async (_event, order: number[]) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updatePersonnelOrder(order);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('personnel-updated'); } catch { } });
    return true;
});

// Personnel Department Periods Handlers
ipcMain.handle('get-personnel-department-periods', async (_event, personId: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getPersonnelDepartmentPeriods(personId);
});

ipcMain.handle('get-all-personnel-department-periods', async () => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getAllPersonnelDepartmentPeriods();
});

ipcMain.handle('add-personnel-department-period', async (_event, period: any) => {
    const auth = getAuthService();
    auth.requirePermission('personal', 'write');
    const adapter = await ensureDatabaseAdapter();
    await adapter.addPersonnelDepartmentPeriod(period);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('personnel-updated'); } catch { } });
    return true;
});

ipcMain.handle('update-personnel-department-period', async (_event, period: any) => {
    const auth = getAuthService();
    auth.requirePermission('personal', 'write');
    const adapter = await ensureDatabaseAdapter();
    await adapter.updatePersonnelDepartmentPeriod(period);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('personnel-updated'); } catch { } });
    return true;
});

ipcMain.handle('delete-personnel-department-period', async (_event, id: number) => {
    const auth = getAuthService();
    auth.requirePermission('personal', 'write');
    const adapter = await ensureDatabaseAdapter();
    await adapter.deletePersonnelDepartmentPeriod(id);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('personnel-updated'); } catch { } });
    return true;
});

// Alias handlers to support legacy/preload channel names used by the renderer
ipcMain.handle('add-person', async (_event, person: any) => {
    const adapter = await ensureDatabaseAdapter();
    const result = await adapter.addPersonnel(person);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('personnel-updated'); } catch { } });
    return { id: result.lastInsertRowid };
});

ipcMain.handle('update-person', async (_event, person: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updatePersonnel(person);
    try {
        const auth = getAuthService();
        await auth.refreshCurrentSession();
        await applyRoleBasedMenuVisibility();
    } catch { }
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('personnel-updated'); } catch { } });
    return true;
});

ipcMain.handle('delete-person', async (_event, id: number) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.deletePersonnel(id);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('personnel-updated'); } catch { } });
    return true;
});

ipcMain.handle('get-person', async (_event, id: number) => {
    const adapter = await ensureDatabaseAdapter();
    try {
        const p = await adapter.getPersonById(id);
        return p || null;
    } catch {
        const list = await adapter.getPersonnel(true);
        return (list || []).find((p: any) => Number(p?.id) === Number(id)) || null;
    }
});

// Guest handlers
ipcMain.handle('get-guests-for-date', async (_event, date: string, department?: string) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getGuestsForDate(date, department);
});

ipcMain.handle('get-all-guests', async (_event, department?: string) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getAllGuests(department);
});

ipcMain.handle('add-guest', async (_event, guest: { date: string; end_date?: string; endDate?: string; name: string; remark: string; department?: string }) => {
    const auth = getAuthService();
    auth.requirePermission('einteilung', 'write'); // or personal, but einteilung makes sense for guests on roster
    const adapter = await ensureDatabaseAdapter();
    await adapter.addGuest(guest);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('guests-updated'); w.webContents.send('duty-roster-updated'); } catch { } });
    return true;
});

ipcMain.handle('delete-guest', async (_event, id: number) => {
    const auth = getAuthService();
    auth.requirePermission('einteilung', 'write');
    const adapter = await ensureDatabaseAdapter();
    await adapter.deleteGuest(id);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('guests-updated'); w.webContents.send('duty-roster-updated'); } catch { } });
    return true;
});

// Shift type handlers
ipcMain.handle('get-shift-types', async () => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getShiftTypes();
});

ipcMain.handle('add-shift-type', async (_event, type: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.addShiftType(type);
    return true;
});

ipcMain.handle('update-shift-type', async (_event, type: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateShiftType(type);
    return true;
});

ipcMain.handle('delete-shift-type', async (_event, id: number) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.deleteShiftType(id);
    return true;
});

// Duty roster handlers
ipcMain.handle('get-duty-roster', async (_event, year: number, department?: string) => {
    const auth = getAuthService();
    const user = auth.getCurrentUser();
    const adapter = await ensureDatabaseAdapter();

    let targetDept = user?.assignedDepartment;
    if (targetDept === 'all' && department) {
        targetDept = department;
    }

    return await adapter.getDutyRoster(year, targetDept);
});

ipcMain.handle('set-duty-roster-entry', async (_event, entry: any) => {
    const auth = getAuthService();
    auth.requirePermission('dienstplan', 'write');
    const currentUser = auth.getCurrentUser();
    if (currentUser) {
        entry.auditUser = { id: currentUser.userId, name: `${currentUser.vorname} ${currentUser.name}`.trim() };
    }
    const adapter = await ensureDatabaseAdapter();
    const result = await adapter.setDutyRosterEntry(entry);
    notifyDutyRosterUpdate();
    return result;
});

ipcMain.handle('bulk-set-duty-roster-entries', async (_event, entries: any[]) => {
    const auth = getAuthService();
    auth.requirePermission('dienstplan', 'write');
    const currentUser = auth.getCurrentUser();
    if (currentUser) {
        const auditUser = { id: currentUser.userId, name: `${currentUser.vorname} ${currentUser.name}`.trim() };
        entries.forEach(e => e.auditUser = auditUser);
    }
    const adapter = await ensureDatabaseAdapter();
    const result = await adapter.bulkSetDutyRosterEntries(entries);
    notifyDutyRosterUpdate();
    return result;
});

// Alias for older preload API name
ipcMain.handle('bulk-set-duty-roster', async (_event, entries: any[]) => {
    const auth = getAuthService();
    auth.requirePermission('dienstplan', 'write');
    const currentUser = auth.getCurrentUser();
    if (currentUser) {
        const auditUser = { id: currentUser.userId, name: `${currentUser.vorname} ${currentUser.name}`.trim() };
        entries.forEach(e => e.auditUser = auditUser);
    }
    const adapter = await ensureDatabaseAdapter();
    const result = await adapter.bulkSetDutyRosterEntries(entries);
    notifyDutyRosterUpdate();
    return result;
});

// Audit Logs
ipcMain.handle('get-audit-logs', async (_event, filters?: { year?: number; month?: number }) => {
    const auth = getAuthService();
    auth.requirePermission('einstellungen', 'read'); 
    const adapter = await ensureDatabaseAdapter();
    
    // Automatisch aufräumen
    try {
        await adapter.cleanupAuditLogs();
    } catch {}

    return await adapter.getAuditLogs(filters);
});

ipcMain.handle('clear-slot-assignments', async () => {
    const auth = getAuthService();
    auth.requirePermission('einteilung', 'write');
    const adapter = await ensureDatabaseAdapter();
    const auditUser = auth.getCurrentUser();
    await adapter.clearSlotAssignments(auditUser);
    notifyDutyRosterUpdate();
    return true;
});

ipcMain.handle('assign-slot', async (_event, entry: { personId: number, personType: string, date: string, slotType: string }) => {
    const auth = getAuthService();
    auth.requirePermission('einteilung', 'write');
    const adapter = await ensureDatabaseAdapter();
    const auditUser = auth.getCurrentUser();
    await adapter.assignSlot(entry, auditUser);
    notifyDutyRosterUpdate();
    return true;
});

// Azubi handlers
ipcMain.handle('get-azubi-list', async (_event, includeInactiveOrDept?: boolean | string, department?: string) => {
    const auth = getAuthService();
    const user = auth.getCurrentUser();
    const adapter = await ensureDatabaseAdapter();

    let incInactive = false;
    let dept: string | undefined = undefined;
    if (typeof includeInactiveOrDept === 'boolean') {
        incInactive = includeInactiveOrDept;
        if (typeof department === 'string') dept = department;
    } else if (typeof includeInactiveOrDept === 'string') {
        dept = includeInactiveOrDept;
    }

    let targetDept = user?.assignedDepartment;
    if (targetDept === 'all' && dept) {
        targetDept = dept;
    } else if (!targetDept && dept) {
        targetDept = dept;
    }

    return await adapter.getAzubiList(targetDept, incInactive);
});

// Set azubi active/inactive
ipcMain.handle('set-azubi-active', async (_event, id: number, active: boolean) => {
    const auth = getAuthService();
    auth.requirePermission('personal', 'write');
    const adapter = await ensureDatabaseAdapter();
    await adapter.setAzubiActive(id, !!active);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('azubi-updated'); w.webContents.send('azubis-updated'); } catch { } });
    return true;
});

ipcMain.handle('add-azubi', async (_event, azubi: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.addAzubi(azubi);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('azubi-updated'); w.webContents.send('azubis-updated'); } catch { } });
    return true;
});

ipcMain.handle('update-azubi', async (_event, azubi: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateAzubi(azubi);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('azubi-updated'); w.webContents.send('azubis-updated'); } catch { } });
    return true;
});

ipcMain.handle('delete-azubi', async (_event, id: number) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.deleteAzubi(id);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('azubi-updated'); w.webContents.send('azubis-updated'); } catch { } });
    return true;
});

ipcMain.handle('update-azubi-order', async (_event, order: number[]) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateAzubiOrder(order);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('azubis-updated'); } catch { } });
    return true;
});

ipcMain.handle('get-azubi', async (_event, id: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getAzubi(id);
});

// Azubi Period handlers
ipcMain.handle('get-azubi-periods', async (_event, azubiId: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getAzubiPeriods(azubiId);
});

ipcMain.handle('get-all-azubi-periods', async () => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getAllAzubiPeriods();
});

ipcMain.handle('add-azubi-period', async (_event, period: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.addAzubiPeriod(period);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('azubis-updated'); } catch { } });
    return true;
});

ipcMain.handle('update-azubi-period', async (_event, id: number, period: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateAzubiPeriod({ ...period, id });
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('azubis-updated'); } catch { } });
    return true;
});

ipcMain.handle('delete-azubi-period', async (_event, id: number) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.deleteAzubiPeriod(id);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('azubis-updated'); } catch { } });
    return true;
});

// Qualification Period handlers
ipcMain.handle('get-qualification-periods', async (_event, personId: number) => {
    const adapter = await ensureDatabaseAdapter();
    const result = await adapter.getQualificationPeriods(personId);
    return result;
});

ipcMain.handle('get-all-qualification-periods', async () => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getAllQualificationPeriods();
});

ipcMain.handle('add-qualification-period', async (_event, period: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.addQualificationPeriod(period);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('personnel-updated'); } catch { } });
    return true;
});

ipcMain.handle('update-qualification-period', async (_event, id: number, period: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateQualificationPeriod({ ...period, id });
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('personnel-updated'); } catch { } });
    return true;
});

ipcMain.handle('delete-qualification-period', async (_event, id: number) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.deleteQualificationPeriod(id);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('personnel-updated'); } catch { } });
    return true;
});

ipcMain.handle('validate-qualification-for-shift', async (_event, personId: number, shiftValue: string, date: string, cellType?: string) => {
    const adapter = await ensureDatabaseAdapter();
    const result = await adapter.validateQualificationForShift(personId, shiftValue, date, cellType);
    return result;
});

// Qualification Types handlers
ipcMain.handle('get-qualification-types', async (_event, activeOnly?: boolean) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getQualificationTypes(activeOnly);
});

ipcMain.handle('add-qualification-type', async (_event, qualType: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.addQualificationType(qualType);
    return true;
});

ipcMain.handle('update-qualification-type', async (_event, id: number, qualType: any) => {
    const mergedQualType = { ...qualType, id };
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateQualificationType(mergedQualType);
    return true;
});

ipcMain.handle('delete-qualification-type', async (_event, id: number) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.deleteQualificationType(id);
    return true;
});

ipcMain.handle('get-qualified-persons-for-position', async (_event, position: string, date: string, cellType?: string) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getQualifiedPersonsForPosition(position, date, cellType);
});

ipcMain.handle('has-qualification-in-month', async (_event, personId: number, qualType: string, yearMonth: string) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.hasQualificationInMonth(personId, qualType, yearMonth);
});

ipcMain.handle('get-active-qualifications', async (_event, personId: number, yearMonth: string) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getActiveQualifications(personId, yearMonth);
});

// Personnel Active Periods handlers
ipcMain.handle('get-personnel-active-periods', async (_event, personId: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getPersonnelActivePeriods(personId);
});

ipcMain.handle('get-all-personnel-active-periods', async () => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getAllPersonnelActivePeriods();
});

ipcMain.handle('add-personnel-active-period', async (_event, period: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.addPersonnelActivePeriod(period);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('personnel-updated'); } catch { } });
    return true;
});

ipcMain.handle('update-personnel-active-period', async (_event, id: number, period: any) => {
    const adapter = await ensureDatabaseAdapter();
    // Ensure ID is passed correctly
    period.id = id;
    await adapter.updatePersonnelActivePeriod(period);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('personnel-updated'); } catch { } });
    return true;
});

ipcMain.handle('delete-personnel-active-period', async (_event, id: number) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.deletePersonnelActivePeriod(id);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('personnel-updated'); } catch { } });
    return true;
});

ipcMain.handle('is-personnel-active-in-month', async (_event, personId: number, yearMonth: string) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.isPersonnelActiveInMonth(personId, yearMonth);
});

// Year Plannings handlers
ipcMain.handle('get-year-plannings', async () => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getYearPlannings();
});

// Shift Transfers (Issue #21)
ipcMain.handle('get-shift-transfers', async (_event, year?: number, month?: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getShiftTransfers(year, month);
});

ipcMain.handle('add-shift-transfer', async (_event, transfer: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.addShiftTransfer(transfer);
    notifyDutyRosterUpdate();
    return true;
});

ipcMain.handle('update-shift-transfer', async (_event, id: number, transfer: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateShiftTransfer(id, transfer);
    notifyDutyRosterUpdate();
    return true;
});

ipcMain.handle('delete-shift-transfer', async (_event, id: number) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.deleteShiftTransfer(id);
    notifyDutyRosterUpdate();
    return true;
});

ipcMain.handle('get-year-planning-for-year', async (_event, year: number, department?: string) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getYearPlanningForYear(year, department);
});

ipcMain.handle('save-year-plannings', async (_event, plannings: { year: number; filePath: string; department?: string }[]) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.saveYearPlannings(plannings);
    return true;
});

ipcMain.handle('delete-year-planning', async (_event, year: number) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.deleteYearPlanning(year);
    return true;
});

// ITW Doctor handlers
ipcMain.handle('get-itw-doctors', async () => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getItwDoctors();
});

ipcMain.handle('add-itw-doctor', async (_event, doctor: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.addItwDoctor(doctor);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('itw-doctors-updated'); w.webContents.send('itw-updated'); } catch { } });
    return true;
});

ipcMain.handle('update-itw-doctor', async (_event, doctor: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateItwDoctor(doctor);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('itw-doctors-updated'); w.webContents.send('itw-updated'); } catch { } });
    return true;
});

ipcMain.handle('delete-itw-doctor', async (_event, id: number) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.deleteItwDoctor(id);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('itw-doctors-updated'); w.webContents.send('itw-updated'); } catch { } });
    return true;
});

ipcMain.handle('update-itw-doctor-order', async (_event, order: number[]) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateItwDoctorOrder(order);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('itw-updated'); } catch { } });
    return true;
});

// Doctor Period handlers
ipcMain.handle('get-doctor-periods', async (_event, doctorId: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getDoctorPeriods(doctorId);
});

ipcMain.handle('get-all-doctor-periods', async () => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getAllDoctorPeriods();
});

ipcMain.handle('add-doctor-period', async (_event, period: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.addDoctorPeriod(period);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('itw-doctors-updated'); w.webContents.send('itw-updated'); } catch { } });
    return true;
});

ipcMain.handle('update-doctor-period', async (_event, id: number, period: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateDoctorPeriod({ ...period, id });
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('itw-doctors-updated'); w.webContents.send('itw-updated'); } catch { } });
    return true;
});

ipcMain.handle('delete-doctor-period', async (_event, id: number) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.deleteDoctorPeriod(id);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('itw-doctors-updated'); w.webContents.send('itw-updated'); } catch { } });
    return true;
});

// Vehicle handlers
ipcMain.handle('get-rtw-vehicles', async (_event, year?: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getRtwVehicles(year);
});

ipcMain.handle('add-rtw-vehicle', async (_event, v: any) => {
    const adapter = await ensureDatabaseAdapter();
    const vehicleId = await adapter.addRtwVehicle(v);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('vehicles-updated'); } catch { } });
    return vehicleId;
});

ipcMain.handle('update-rtw-vehicle', async (_event, v: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateRtwVehicle(v);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('vehicles-updated'); } catch { } });
    return true;
});

ipcMain.handle('delete-rtw-vehicle', async (_event, id: number) => {
    const adapter = await ensureDatabaseAdapter();
    let y: number | undefined;
    try { const ys = await adapter.getSetting('year'); if (ys) y = Number(ys); } catch { }
    await adapter.deleteRtwVehicle(id, y);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('vehicles-updated'); } catch { } });
    return true;
});

ipcMain.handle('update-rtw-vehicle-order', async (_event, order: number[]) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateRtwVehicleOrder(order);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('vehicles-updated'); } catch { } });
    return true;
});

ipcMain.handle('get-nef-vehicles', async (_event, year?: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getNefVehicles(year);
});

ipcMain.handle('add-nef-vehicle', async (_event, v: any) => {
    const adapter = await ensureDatabaseAdapter();
    const vehicleId = await adapter.addNefVehicle(v);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('vehicles-updated'); } catch { } });
    return vehicleId;
});

ipcMain.handle('update-nef-vehicle', async (_event, v: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateNefVehicle(v);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('vehicles-updated'); } catch { } });
    return true;
});

ipcMain.handle('delete-nef-vehicle', async (_event, id: number) => {
    const adapter = await ensureDatabaseAdapter();
    let y: number | undefined;
    try { const ys = await adapter.getSetting('year'); if (ys) y = Number(ys); } catch { }
    await adapter.deleteNefVehicle(id, y);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('vehicles-updated'); } catch { } });
    return true;
});

ipcMain.handle('update-nef-vehicle-order', async (_event, order: number[]) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateNefVehicleOrder(order);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('vehicles-updated'); } catch { } });
    return true;
});

// ITW Vehicles handlers
ipcMain.handle('get-itw-vehicles', async (_event, year?: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getItwVehicles(year);
});

ipcMain.handle('add-itw-vehicle', async (_event, v: { name: string }) => {
    const adapter = await ensureDatabaseAdapter();
    const vehicleId = await adapter.addItwVehicle(v);
    // Auto-enable ITW if a vehicle is added
    await adapter.setSetting('itw', 'true');
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('vehicles-updated'); } catch { } });
    return vehicleId;
});

ipcMain.handle('update-itw-vehicle', async (_event, v: { id: number, name: string }) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateItwVehicle(v);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('vehicles-updated'); } catch { } });
    return true;
});

ipcMain.handle('delete-itw-vehicle', async (_event, id: number, currentYear?: number) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.deleteItwVehicle(id, currentYear);
    // Check if any ITW vehicles remain active
    const remaining = await adapter.getItwVehicles();
    const isActive = remaining.length > 0;
    await adapter.setSetting('itw', String(isActive));
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('vehicles-updated'); } catch { } });
    return true;
});

ipcMain.handle('update-itw-vehicle-order', async (_event, order: number[]) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateItwVehicleOrder(order);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('settings-updated'); } catch { } });
    return true;
});

ipcMain.handle('get-rtw-vehicle-activations', async (_event, year: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getRtwVehicleActivations(year);
});

ipcMain.handle('set-rtw-vehicle-activation', async (_event, vehicleId: number, year: number, month: number, enabled: boolean) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.setRtwVehicleActivation(vehicleId, year, month, enabled);
    return true;
});

ipcMain.handle('get-nef-vehicle-activations', async (_event, year: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getNefVehicleActivations(year);
});

ipcMain.handle('set-nef-vehicle-activation', async (_event, vehicleId: number, year: number, month: number, enabled: boolean) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.setNefVehicleActivation(vehicleId, year, month, enabled);
    return true;
});

// --- RTW Vehicle Periods ---
ipcMain.handle('get-rtw-vehicle-periods', async (_event, vehicleId: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getRtwVehiclePeriods(vehicleId);
});

ipcMain.handle('get-all-rtw-vehicle-periods', async () => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getAllRtwVehiclePeriods();
});

ipcMain.handle('add-rtw-vehicle-period', async (_event, period: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.addRtwVehiclePeriod(period);
    return true;
});

ipcMain.handle('update-rtw-vehicle-period', async (_event, period: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateRtwVehiclePeriod(period);
    return true;
});

ipcMain.handle('delete-rtw-vehicle-period', async (_event, id: number) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.deleteRtwVehiclePeriod(id);
    return true;
});

// --- NEF Vehicle Periods ---
ipcMain.handle('get-nef-vehicle-periods', async (_event, vehicleId: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getNefVehiclePeriods(vehicleId);
});

ipcMain.handle('get-all-nef-vehicle-periods', async () => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getAllNefVehiclePeriods();
});

ipcMain.handle('add-nef-vehicle-period', async (_event, period: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.addNefVehiclePeriod(period);
    return true;
});

ipcMain.handle('update-nef-vehicle-period', async (_event, period: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateNefVehiclePeriod(period);
    return true;
});

ipcMain.handle('delete-nef-vehicle-period', async (_event, id: number) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.deleteNefVehiclePeriod(id);
    return true;
});

// ITW Vehicle Periods handlers
ipcMain.handle('get-itw-vehicle-periods', async (_event, vehicleId: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getItwVehiclePeriods(vehicleId);
});

ipcMain.handle('get-all-itw-vehicle-periods', async () => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getAllItwVehiclePeriods();
});

ipcMain.handle('add-itw-vehicle-period', async (_event, period: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.addItwVehiclePeriod(period);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('vehicles-updated'); } catch { } });
    return true;
});

ipcMain.handle('update-itw-vehicle-period', async (_event, period: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateItwVehiclePeriod(period);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('vehicles-updated'); } catch { } });
    return true;
});

ipcMain.handle('delete-itw-vehicle-period', async (_event, id: number) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.deleteItwVehiclePeriod(id);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('vehicles-updated'); } catch { } });
    return true;
});

// Vehicle Special Days & Peak Coverage IPC Handlers
ipcMain.handle('get-vehicle-special-days', async (_event, vehicleType: string, vehicleId: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getVehicleSpecialDays(vehicleType, vehicleId);
});

ipcMain.handle('get-all-vehicle-special-days', async (_event, year?: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getAllVehicleSpecialDays(year);
});

ipcMain.handle('set-vehicle-special-days', async (_event, vehicleType: string, vehicleId: number, specialDays: any[]) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.setVehicleSpecialDays(vehicleType, vehicleId, specialDays);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('vehicles-updated'); } catch { } });
    return true;
});

ipcMain.handle('set-vehicle-periods', async (_event, vehicleType: string, vehicleId: number, periods: any[]) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.setVehiclePeriodsGeneric(vehicleType, vehicleId, periods);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('vehicles-updated'); } catch { } });
    return true;
});

ipcMain.handle('set-nef-occupancy', async (_event, id: number, mode: '24h' | 'tag') => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.setNefOccupancyMode(id, mode);
    return true;
});

// --- Vehicle Position handlers ---
ipcMain.handle('get-vehicle-positions', async (_event, vehicleType: string, vehicleId: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getVehiclePositions(vehicleType, vehicleId);
});

ipcMain.handle('get-vehicle-positions-with-qualifications', async (_event, vehicleType: string, vehicleId: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getVehiclePositionsWithQualifications(vehicleType, vehicleId);
});

ipcMain.handle('add-vehicle-position', async (_event, position: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.addVehiclePosition(position);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('settings-updated'); } catch { } });
    return true;
});

ipcMain.handle('update-vehicle-position', async (_event, position: any) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateVehiclePosition(position);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('settings-updated'); } catch { } });
    return true;
});

ipcMain.handle('delete-vehicle-position', async (_event, id: number) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.deleteVehiclePosition(id);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('settings-updated'); } catch { } });
    return true;
});

ipcMain.handle('update-vehicle-position-order', async (_event, order: number[]) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.updateVehiclePositionOrder(order);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('settings-updated'); } catch { } });
    return true;
});

// Holiday handlers
ipcMain.handle('get-holidays-for-year', async (_event, year: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getHolidaysForYear(year);
});

ipcMain.handle('get-holidays', async (_event, year: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getHolidaysForYear(year);
});

ipcMain.handle('set-holidays-for-year', async (_event, year: number, dates: any[]) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.setHolidaysForYear(year, dates);
    return true;
});

// Alias for preload API name
ipcMain.handle('set-holidays', async (_event, year: number, dates: any[]) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.setHolidaysForYear(year, dates);
    return true;
});

ipcMain.handle('add-holiday', async (_event, date: string, name?: string) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.addHoliday(date, name);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('settings-updated'); } catch { } });
    return true;
});

ipcMain.handle('delete-holiday', async (_event, date: string) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.deleteHoliday(date);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('settings-updated'); } catch { } });
    return true;
});

// Pattern handlers
ipcMain.handle('get-itw-patterns', async (_event, department?: string) => {
    const dbManager = getDatabaseManager();
    const adapter = await dbManager.getItwAdapter();
    return await adapter.getItwPatterns(department);
});

ipcMain.handle('set-itw-patterns', async (_event, patterns: any[]) => {
    const dbManager = getDatabaseManager();
    const adapter = await dbManager.getItwAdapter();
    await adapter.setItwPatterns(patterns);
    BrowserWindow.getAllWindows().forEach(w => {
        try {
            w.webContents.send('settings-updated');
            w.webContents.send('itw-updated');
        } catch { }
    });
    return true;
});

ipcMain.handle('generate-itw-plannings-for-year', async (_event, year: number) => {
    const dbManager = getDatabaseManager();
    const mainAdapter = dbManager.getAdapter();
    const itwAdapter = await dbManager.getItwAdapter();
    
    // Fetch holidays from main DB
    const holidays = await mainAdapter.getHolidaysForYear(year);
    const holidayDates = holidays.map((h: any) => h.date);
    
    await itwAdapter.generateItwPlanningsForYear(year, holidayDates);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('settings-updated'); } catch { } });
    return await itwAdapter.getItwPatterns();
});

ipcMain.handle('get-dept-patterns', async () => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getDeptPatterns();
});

ipcMain.handle('set-dept-patterns', async (_event, patterns: any[]) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.setDeptPatterns(patterns);
    return true;
});

// ITW Feature
ipcMain.handle('get-itw-phase-assignments', async (_event, startDate?: string) => {
    const dbManager = getDatabaseManager();
    const adapter = await dbManager.getItwAdapter();
    return await adapter.getItwPhaseAssignments(startDate);
});

ipcMain.handle('add-itw-phase-assignment', async (_event, startDate: string, personId: number, role: string) => {
    let auditUser: { id: number; name: string } | undefined;
    try {
        const auth = getAuthService();
        const currentUser = auth.getCurrentUser();
        if (currentUser) {
            auditUser = { id: currentUser.userId, name: `${currentUser.vorname} ${currentUser.name}`.trim() };
        }
    } catch { }

    const dbManager = getDatabaseManager();
    const adapter = await dbManager.getItwAdapter();
    await adapter.addItwPhaseAssignment(startDate, personId, role, auditUser);
    return true;
});

ipcMain.handle('remove-itw-phase-assignment', async (_event, startDate: string, personId: number) => {
    let auditUser: { id: number; name: string } | undefined;
    try {
        const auth = getAuthService();
        const currentUser = auth.getCurrentUser();
        if (currentUser) {
            auditUser = { id: currentUser.userId, name: `${currentUser.vorname} ${currentUser.name}`.trim() };
        }
    } catch { }

    const dbManager = getDatabaseManager();
    const adapter = await dbManager.getItwAdapter();
    await adapter.removeItwPhaseAssignment(startDate, personId, auditUser);
    return true;
});

ipcMain.handle('get-itw-duty-roster', async (_event, year: number) => {
    const dbManager = getDatabaseManager();
    const adapter = await dbManager.getItwAdapter();
    return await adapter.getItwDutyRoster(year);
});

ipcMain.handle('set-itw-duty-roster-entry', async (_event, entry: { personId: number; personType?: string; date: string; value: string; type: string; manual_edit?: number; auditUser?: { id: number; name: string } }) => {
    try {
        if (!entry.auditUser) {
            const auth = getAuthService();
            const currentUser = auth.getCurrentUser();
            if (currentUser) {
                entry.auditUser = { id: currentUser.userId, name: `${currentUser.vorname} ${currentUser.name}`.trim() };
            }
        }
    } catch { }

    const dbManager = getDatabaseManager();
    const adapter = await dbManager.getItwAdapter();
    await adapter.setItwDutyRosterEntry(entry);
    BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('itw-duty-roster-updated'); } catch { } });
    return true;
});

// Excel Import/Export handlers
ipcMain.handle('import-personnel-excel', async (_event, filePath: string, replaceExisting = false) => {
    const adapter = await ensureDatabaseAdapter();
    const result = await adapter.importPersonnelFromExcel(filePath, replaceExisting);
    if (result.success) {
        BrowserWindow.getAllWindows().forEach(w => { try { w.webContents.send('personnel-updated'); } catch { } });
    }
    return result;
});

ipcMain.handle('export-personnel-excel', async (_event, filePath: string) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.exportPersonnelToExcel(filePath);
    return true;
});

ipcMain.handle('create-personnel-template', async (_event, filePath: string) => {
    const adapter = await ensureDatabaseAdapter();
    await adapter.createPersonnelTemplate(filePath);
    return true;
});

// File dialog handlers
ipcMain.handle('show-open-dialog', async (_event, options: any) => {
    const parent = BrowserWindow.getFocusedWindow() || (setupWindow ?? undefined) || undefined;
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
    return result;
});

ipcMain.handle('show-save-dialog', async (_event, options: any) => {
    const result = await dialog.showSaveDialog(options);
    return result;
});

ipcMain.handle('export-html-to-pdf', async (_event, options: { html: string; title?: string; defaultFileName?: string; landscape?: boolean }) => {
    try {
        const parent = BrowserWindow.getFocusedWindow() || (BrowserWindow.getAllWindows().length > 0 ? BrowserWindow.getAllWindows()[0] : undefined);
        const defaultPath = options.defaultFileName || `${options.title || 'Export'}.pdf`;
        const saveDialogOptions = {
            title: options.title || 'Als PDF speichern',
            defaultPath,
            filters: [{ name: 'PDF Dokument', extensions: ['pdf'] }]
        };
        const { canceled, filePath } = parent
            ? await dialog.showSaveDialog(parent, saveDialogOptions)
            : await dialog.showSaveDialog(saveDialogOptions);

        if (canceled || !filePath) {
            return { success: false, canceled: true };
        }

        const printWindow = new BrowserWindow({
            show: false,
            width: 1200,
            height: 900,
            webPreferences: {
                nodeIntegration: false,
                contextIsolation: true
            }
        });

        const fullHtml = `<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>${options.title || 'PDF Export'}</title>
    <style>
        @page {
            size: A4 ${options.landscape !== false ? 'landscape' : 'portrait'};
            margin: 6mm;
        }
        body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            margin: 0;
            padding: 0;
            color: #1f2937;
            background: #ffffff;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
        }
        * {
            box-sizing: border-box;
        }
    </style>
</head>
<body>
    ${options.html}
</body>
</html>`;

        await printWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(fullHtml)}`);
        
        await new Promise(res => setTimeout(res, 300));

        const pdfData = await printWindow.webContents.printToPDF({
            landscape: options.landscape !== false,
            pageSize: 'A4',
            printBackground: true,
            margins: {
                marginType: 'custom',
                top: 0.2,
                bottom: 0.2,
                left: 0.2,
                right: 0.2
            }
        });

        fs.writeFileSync(filePath, pdfData);
        printWindow.close();

        return { success: true, filePath };
    } catch (err: any) {
        console.error('[PDF Export] Error:', err);
        return { success: false, error: err?.message || String(err) };
    }
});

// Setup IPCs
ipcMain.handle('get-setup-defaults', async () => {
    const globalCfg = getGlobalDbConfigPath();
    const globalDir = globalCfg ? readDbDirFromConfigFile(globalCfg) : null;
    const defaults = {
        suggestedDir: globalDir || suggestDefaultDbDir(),
        userDataDir: path.join(app.getPath('userData'), 'DB'),
        portableDir: process.env.PORTABLE_EXECUTABLE_DIR || null,
    };
    return { success: true, defaults };
});

ipcMain.handle('test-dir-writable', async (_e, dir: string) => {
    try {
        if (!dir || typeof dir !== 'string') throw new Error('Ungültiger Pfad');
        fs.mkdirSync(dir, { recursive: true });
        const probe = path.join(dir, '.rd-plan-write-test.tmp');
        fs.writeFileSync(probe, 'ok');
        fs.unlinkSync(probe);
        return { success: true };
    } catch (e: any) {
        return { success: false, message: e?.message || String(e) };
    }
});

ipcMain.handle('finalize-setup', async (_e, dir: string) => {
    try {
        if (!dir || typeof dir !== 'string' || !dir.trim()) throw new Error('Kein Zielordner gewählt');
        fs.mkdirSync(dir, { recursive: true });
        fs.accessSync(dir, fs.constants.W_OK);
        const cfgPath = getDbConfigPath();
        fs.writeFileSync(cfgPath, JSON.stringify({ dbDir: dir }, null, 2), 'utf-8');
        // zusätzlich globale Konfiguration neben der EXE/PORTABLE_EXECUTABLE_DIR schreiben (Best Effort)
        try {
            const res = writeGlobalDbConfig(dir);
        } catch (e) {
        }
        app.relaunch();
        app.exit(0);
        return { success: true };
    } catch (e: any) {
        return { success: false, message: e?.message || String(e) };
    }
});

// Message box handler (native Confirm/Info/Warning dialogs)
ipcMain.handle('show-message-box', async (_event, options: Electron.MessageBoxOptions) => {
    const result = await dialog.showMessageBox(options);
    return result;
});

// Create database backup (SQLite file copy)
ipcMain.handle('create-database-backup', async (_event, opts?: { year?: number; month?: number }) => {
    try {
        const dir = await createDatabaseBackup(opts);
        return { success: true, dir };
    } catch (e: any) {
        return { success: false, message: e?.message || String(e) };
    }
});

// DB summary for preview (counts for given year/month)
ipcMain.handle('get-database-summary', async (_event, year?: number, month?: number) => {
    try {
        const adapter = await ensureDatabaseAdapter();
        const [pers, az] = await Promise.all([
            adapter.getPersonnel(),
            adapter.getAzubiList(),
        ]);
        let roster = await adapter.getDutyRoster(year ?? new Date().getFullYear());
        if (typeof month === 'number') {
            roster = (roster || []).filter(r => {
                if (!r || !r.date) return false;
                const d = new Date(String(r.date));
                return d.getMonth() === month;
            });
        }
        return {
            success: true,
            counts: {
                personnel: pers?.length || 0,
                azubis: az?.length || 0,
                dutyRoster: roster?.length || 0,
            }
        };
    } catch (e: any) {
        return { success: false, message: e?.message || String(e) };
    }
});

// Backups: list, summary, restore
ipcMain.handle('list-backups', async (_event, limit?: number) => {
    try {
        const list = await listDatabaseBackups(limit);
        return { success: true, list };
    } catch (e: any) {
        return { success: false, message: e?.message || String(e) };
    }
});

ipcMain.handle('get-backup-summary', async (_event, backupDir: string, year?: number, month?: number) => {
    try {
        const counts = await getSummaryForBackup(backupDir, year, month);
        return { success: true, counts };
    } catch (e: any) {
        return { success: false, message: e?.message || String(e) };
    }
});

function broadcastAllDataUpdated() {
    BrowserWindow.getAllWindows().forEach(w => {
        try {
            w.webContents.send('personnel-updated');
            w.webContents.send('vehicles-updated');
            w.webContents.send('duty-roster-updated');
            w.webContents.send('settings-updated');
            w.webContents.send('azubis-updated');
            w.webContents.send('azubi-updated');
            w.webContents.send('itw-doctors-updated');
            w.webContents.send('itw-updated');
            w.webContents.send('guests-updated');
            w.webContents.send('holidays-updated');
        } catch { }
    });
}

ipcMain.handle('notify-all-updated', async () => {
    broadcastAllDataUpdated();
    return { success: true };
});

ipcMain.handle('restore-backup', async (_event, backupDir: string) => {
    try {
        await restoreDatabaseFromBackup(backupDir);
        // After restore, relaunch app to ensure DB connection reloads
        app.relaunch();
        app.exit(0);
        return { success: true };
    } catch (e: any) {
        return { success: false, message: e?.message || String(e) };
    }
});

// Import selected tables from a backup DB into current DB (merge, not full restore)
ipcMain.handle('import-backup', async (_event, backupDbPath: string, options?: { personnel?: boolean; azubis?: boolean; assignments?: boolean; qualifications?: boolean; individualSettings?: boolean; dutyRoster?: boolean; replaceExisting?: boolean }) => {
    try {
        const res = await importFromBackup(backupDbPath, options);
        broadcastAllDataUpdated();
        return { success: true, result: res };
    } catch (e: any) {
        return { success: false, message: e?.message || String(e) };
    }
});

// Update Management handlers
ipcMain.handle('get-current-version', async () => {
    try {
        const versionInfo = await getCurrentVersion();
        const updateMgr = getUpdateManager();
        const appVersion = await updateMgr.getAppVersion();
        return { success: true, versionInfo, appVersion };
    } catch (e: any) {
        return { success: false, message: e?.message || String(e) };
    }
});

ipcMain.handle('create-manual-backup', async (_event, label: string) => {
    try {
        const updateMgr = getUpdateManager();
        const backupPath = await updateMgr.createManualBackup(label);
        return { success: true, backupPath };
    } catch (e: any) {
        return { success: false, message: e?.message || String(e) };
    }
});

ipcMain.handle('check-for-updates', async () => {
    try {
        const updateMgr = getUpdateManager();
        const needsUpdate = await updateMgr.needsUpdate();
        const currentVersion = await getCurrentVersion();
        const appVersion = await updateMgr.getAppVersion();

        return {
            success: true,
            needsUpdate,
            currentVersion,
            appVersion
        };
    } catch (e: any) {
        return { success: false, message: e?.message || String(e) };
    }
});

ipcMain.handle('perform-manual-update', async () => {
    try {
        const result = await performUpdate();
        return result;
    } catch (e: any) {
        return { success: false, message: e?.message || String(e) };
    }
});


// Settings Import/Export handlers
ipcMain.handle('import-settings-json', async (_event, filePath: string, replaceExisting: boolean = false) => {
    try {
        const adapter = await ensureDatabaseAdapter();
        const result = await adapter.importSettingsFromJson(filePath, replaceExisting);

        // Notify all windows about settings update
        broadcastAllDataUpdated();

        return result;
    } catch (error) {
        throw error;
    }
});

ipcMain.handle('export-settings-json', async (_event, filePath: string) => {
    try {
        const adapter = await ensureDatabaseAdapter();
        await adapter.exportSettingsToJson(filePath);
        return { success: true };
    } catch (error) {
        throw error;
    }
});

ipcMain.handle('export-settings-excel', async (_event, filePath: string) => {
    try {
        const adapter = await ensureDatabaseAdapter();
        await adapter.exportSettingsToExcel(filePath);
        return { success: true };
    } catch (error) {
        throw error;
    }
});

ipcMain.handle('create-settings-template', async (_event, filePath: string) => {
    try {
        const adapter = await ensureDatabaseAdapter();
        await adapter.createSettingsTemplate(filePath);
        return { success: true };
    } catch (error) {
        throw error;
    }
});

// Roster Import handler
ipcMain.handle('import-duty-roster', async (_event, filePath: string, year: number, month?: number | { start: number, end: number }, options?: { mappings?: Record<string, number> }) => {
    try {
        const adapter = await ensureDatabaseAdapter();
        const result = await adapter.importDutyRoster(filePath, year, month, options);

        if (result.success) {
            broadcastAllDataUpdated();
        }

        return result;
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Ein unbekannter Fehler ist aufgetreten.';
        return { success: false, message: `Fehler beim Import: ${message}`, importedCount: 0 };
    }
});

// Roster Import preview handler
ipcMain.handle('preview-duty-roster-import', async (_event, filePath: string, year: number, month?: number) => {
    try {
        const result = await previewDutyRosterImport(filePath, year, month);
        return result;
    } catch (error) {
        const message = error instanceof Error ? error.message : 'Ein unbekannter Fehler ist aufgetreten.';
        return { success: false, message };
    }
});

// Diagnostics: expose DB path decision and packaged assets info for debugging
ipcMain.handle('get-diagnostics', async () => {
    try {
        const mgr = getDatabaseManager();
        const dbDiag = mgr.getDiagnostics?.() || {};
        const rendererDir = path.join(__dirname, '../renderer');
        const assetsDir = path.join(rendererDir, 'assets');
        const portableDir = process.env.PORTABLE_EXECUTABLE_DIR || null;
        let headerPngs: Array<{ file: string; absPath: string; size?: number }> = [];
        try {
            const files = fs.readdirSync(assetsDir).filter(f => /^Header-.*\.png$/i.test(f));
            headerPngs = files.map(f => {
                const absPath = path.join(assetsDir, f);
                let size: number | undefined = undefined;
                try { size = fs.statSync(absPath).size; } catch { }
                return { file: f, absPath, size };
            });
        } catch (e) {
            // ignore, folder may not exist in dev
        }
        return {
            success: true,
            db: dbDiag,
            paths: {
                __dirname,
                rendererDir,
                assetsDir,
                portableDir,
            },
            assets: {
                headerPngs
            }
        };
    } catch (e: any) {
        return { success: false, message: e?.message || String(e) };
    }
});

// Test qualification periods functionality
ipcMain.handle('test-qualification-periods', async () => {
    try {
        const adapter = await ensureDatabaseAdapter();
        const results = [];

        // Test 1: Create test person
        await adapter.addPersonnel({
            name: 'TestPerson',
            vorname: 'Qualification',
            teilzeit: 100
        });

        // Find the test person ID by querying
        const personnel = await adapter.getPersonnel();
        const testPerson = personnel.find(p => p.name === 'TestPerson' && p.vorname === 'Qualification');
        if (!testPerson) throw new Error('Test person not found after creation');
        const testPersonId = testPerson.id;
        results.push(`✓ Created test person with ID: ${testPersonId}`);

        // Test 2: Add qualification periods
        const period1 = {
            person_id: testPersonId,
            qual_type: 'Fahrzeugführer',
            start_ym: '2024-01',
            end_ym: '2024-12',
            active: true
        };

        await adapter.addQualificationPeriod(period1);
        results.push(`✓ Created qualification period`);

        // Test 3: Load periods
        const periods = await adapter.getQualificationPeriods(testPersonId);
        results.push(`✓ Found ${periods.length} qualification periods`);

        if (periods.length > 0) {
            // Test 4: Test validation
            const hasQual = await adapter.hasQualificationInMonth(testPersonId, 'Fahrzeugführer', '2024-06');
            results.push(`✓ Has qualification in 2024-06: ${hasQual}`);

            // Cleanup - delete the qualification period
            await adapter.deleteQualificationPeriod(periods[0].id);
        }

        // Delete test personnel
        await adapter.deletePersonnel(testPersonId);
        results.push(`✓ Cleanup completed`);

        return { success: true, results };
    } catch (e: any) {
        return { success: false, message: e?.message || String(e), stack: e?.stack };
    }
});

// Header background: set from file (store as data URL in settings)
// (Entfernt) Header-Hintergrund-Auswahl – Header ist fest eingebettet

// DB directory config: get and set
ipcMain.handle('get-db-config', async () => {
    try {
        const mgr = getDatabaseManager();
        const diag = mgr.getDiagnostics?.() || {};
        const userData = app.getPath('userData');
        const cfgPath = path.join(userData, 'db-config.json');
        let configuredDir: string | null = null;
        try {
            if (fs.existsSync(cfgPath)) {
                const raw = fs.readFileSync(cfgPath, 'utf-8');
                const json = JSON.parse(raw || '{}');
                if (json && typeof json.dbDir === 'string' && json.dbDir.trim()) configuredDir = json.dbDir.trim();
            }
        } catch { }
        const portableDir = process.env.PORTABLE_EXECUTABLE_DIR;
        const exePath = app.getPath('exe');
        const appRoot = (portableDir && portableDir.trim()) ? portableDir : path.dirname(exePath);
        const defaultAppDir = path.join(appRoot, 'DB');
        const defaultUserDataDir = path.join(userData, 'DB');
        return {
            success: true,
            currentPath: diag?.chosenDbPath || null,
            configuredDir,
            defaults: {
                appDir: defaultAppDir,
                userDataDir: defaultUserDataDir,
            },
            attempts: diag?.attempts || [],
            env: { portableDir: portableDir || null },
        };
    } catch (e: any) {
        return { success: false, message: e?.message || String(e) };
    }
});

ipcMain.handle('set-db-dir', async (_event, targetDir: string) => {
    try {
        if (!targetDir || typeof targetDir !== 'string') throw new Error('Ungültiges Zielverzeichnis');
        const userData = app.getPath('userData');
        const cfgPath = path.join(userData, 'db-config.json');

        // Ensure target directory exists
        try { fs.mkdirSync(targetDir, { recursive: true }); } catch { }
        try { fs.accessSync(targetDir, fs.constants.W_OK); } catch { throw new Error('Kein Schreibzugriff auf das Zielverzeichnis'); }

        // Read existing config
        let existingConfig: any = {};
        try {
            if (fs.existsSync(cfgPath)) {
                const raw = fs.readFileSync(cfgPath, 'utf-8');
                existingConfig = JSON.parse(raw || '{}');
            }
        } catch { }

        // Write local config (db-config.json in userData)
        try {
            fs.writeFileSync(cfgPath, JSON.stringify({ ...existingConfig, dbDir: targetDir }, null, 2), 'utf-8');
        } catch (e) {
            throw new Error('Konfiguration konnte nicht geschrieben werden');
        }

        // Write global config (db-config.json next to executable)
        try {
            const res = writeGlobalDbConfig(targetDir);
        } catch (e) {
        }

        // Relaunch app to use new database location
        app.relaunch();
        app.exit(0);
        return { success: true };
    } catch (e: any) {
        return { success: false, message: e?.message || String(e) };
    }
});

ipcMain.handle('set-itw-database-connection', async (_event, connectionString: string) => {
    try {
        if (!connectionString || typeof connectionString !== 'string') throw new Error('Ungültiger Datenbank-Pfad');
        const userData = app.getPath('userData');
        const cfgPath = path.join(userData, 'db-config.json');

        // Read existing config
        let existingConfig: any = {};
        try {
            if (fs.existsSync(cfgPath)) {
                const raw = fs.readFileSync(cfgPath, 'utf-8');
                existingConfig = JSON.parse(raw || '{}');
            }
        } catch { }

        // Write local config (db-config.json in userData)
        try {
            fs.writeFileSync(cfgPath, JSON.stringify({ ...existingConfig, itwDatabasePath: connectionString }, null, 2), 'utf-8');
        } catch (e) {
            throw new Error('Konfiguration konnte nicht geschrieben werden');
        }

        return { success: true };
    } catch (e: any) {
        return { success: false, message: e?.message || String(e) };
    }
});

// Window management functions
function openWindow(htmlFile: string, windowVar: string, width = 800, height = 600) {
    const existing = (global as any)[windowVar] as BrowserWindow | null;
    if (existing && !existing.isDestroyed()) {
        try {
            if (existing.isMinimized()) existing.restore();
            existing.focus();
            existing.webContents.focus();
            return existing;
        } catch { }
    }

    const win = new BrowserWindow({
        width,
        height,
        acceptFirstMouse: true,
        icon: path.join(__dirname, '../media/Icon.icns'),
        webPreferences: {
            preload: path.join(__dirname, '../preload.js'),
            nodeIntegration: false,
            contextIsolation: true
        }
    });

    try {
        win.removeMenu();
        win.setMenu(null);
        win.setAutoHideMenuBar(false);
        win.setMenuBarVisibility(false);
    } catch { }

    win.on('focus', () => {
        try {
            if (!win.isDestroyed()) {
                win.webContents.focus();
            }
        } catch { }
    });

    const filePath = path.join(__dirname, `../renderer/${htmlFile}`);
    win.loadFile(filePath);

    (global as any)[windowVar] = win;

    win.on('closed', () => {
        (global as any)[windowVar] = null;
    });

    return win;
}

function openWindowWithQuery(htmlFile: string, windowVar: string, width = 800, height = 600, query?: Record<string, string>) {
    const existing = (global as any)[windowVar] as BrowserWindow | null;
    if (existing && !existing.isDestroyed()) {
        try {
            if (existing.isMinimized()) existing.restore();
            const filePath = path.join(__dirname, `../renderer/${htmlFile}`);
            try {
                (existing as any).loadFile(filePath, query ? { query } : undefined);
            } catch {
                existing.loadFile(filePath);
            }
            existing.focus();
            existing.webContents.focus();
            return existing;
        } catch { }
    }

    const win = new BrowserWindow({
        width,
        height,
        acceptFirstMouse: true,
        icon: path.join(__dirname, '../media/Icon.icns'),
        webPreferences: {
            preload: path.join(__dirname, '../preload.js'),
            nodeIntegration: false,
            contextIsolation: true
        }
    });

    try {
        win.removeMenu();
        win.setMenu(null);
        win.setAutoHideMenuBar(false);
        win.setMenuBarVisibility(false);
    } catch { }

    win.on('focus', () => {
        try {
            if (!win.isDestroyed()) {
                win.webContents.focus();
            }
        } catch { }
    });

    const filePath = path.join(__dirname, `../renderer/${htmlFile}`);
    try {
        // Electron supports query option in loadFile
        (win as any).loadFile(filePath, query ? { query } : undefined);
    } catch {
        // Fallback ohne Query
        win.loadFile(filePath);
    }

    (global as any)[windowVar] = win;

    win.on('closed', () => {
        (global as any)[windowVar] = null;
    });

    return win;
}

// Window opening handlers
ipcMain.handle('open-settings', () => {
    if (!settingsWindow) {
        settingsWindow = openWindow('settings.html', 'settingsWindow');
    } else {
        settingsWindow.focus();
    }
    return true;
});

ipcMain.handle('open-personnel', () => {
    if (!personnelWindow) {
        personnelWindow = openWindow('personnel.html', 'personnelWindow', 1000, 700);
    } else {
        personnelWindow.focus();
    }
    return true;
});

ipcMain.handle('open-duty-roster', () => {
    if (!dutyRosterWindow) {
        dutyRosterWindow = openWindow('dutyRoster.html', 'dutyRosterWindow', 1400, 900);
    } else {
        dutyRosterWindow.focus();
    }
    return true;
});

ipcMain.handle('open-azubis', () => {
    if (!azubiWindow) {
        azubiWindow = openWindow('azubis.html', 'azubiWindow', 800, 600);
    } else {
        azubiWindow.focus();
    }
    return true;
});

// Compatibility: listen for "*-window" channels sent via ipcRenderer.send(...)
ipcMain.on('open-settings-window', () => {
    if (!settingsWindow) {
        settingsWindow = openWindow('settings.html', 'settingsWindow');
    } else {
        settingsWindow.focus();
    }
});

ipcMain.on('open-personnel-window', () => {
    if (!personnelWindow) {
        personnelWindow = openWindow('personnel.html', 'personnelWindow', 1000, 700);
    } else {
        personnelWindow.focus();
    }
});

ipcMain.on('open-duty-roster-window', () => {
    if (!dutyRosterWindow) {
        dutyRosterWindow = openWindow('dutyRoster.html', 'dutyRosterWindow', 1400, 900);
    } else {
        dutyRosterWindow.focus();
    }
});

ipcMain.on('open-azubi-window', () => {
    if (!azubiWindow) {
        azubiWindow = openWindow('azubis.html', 'azubiWindow', 800, 600);
    } else {
        azubiWindow.focus();
    }
});

ipcMain.on('open-itw-window', () => {
    if (!itwWindow) {
        itwWindow = openWindow('itw.html', 'itwWindow', 900, 700);
    } else {
        itwWindow.focus();
    }
});

ipcMain.on('open-vehicles-window', () => {
    if (!vehiclesWindow) {
        vehiclesWindow = openWindow('vehicles.html', 'vehiclesWindow', 1000, 700);
    } else {
        vehiclesWindow.focus();
    }
});

ipcMain.on('open-values-window', () => {
    const win = openWindow('values.html', 'valuesWindow', 1000, 700);
    try { win.focus(); } catch { }
});

// Add/Edit windows (Personen/Azubis/ITW/Fahrzeuge) + Confirm Delete
ipcMain.on('open-add-person-window', () => {
    openWindow('addPerson.html', 'addPersonWindow', 600, 480);
});

ipcMain.on('open-edit-person-window', (_ev, id: number, tab?: string) => {
    openWindowWithQuery('editPerson.html', 'editPersonWindow', 740, 580, { id: String(id ?? ''), tab: String(tab || '') });
});

ipcMain.on('open-confirm-delete-window', (_ev, id: number, type: string = 'person') => {
    openWindowWithQuery('confirmDelete.html', 'confirmDeleteWindow', 500, 320, { id: String(id ?? ''), type: String(type ?? 'person') });
});

ipcMain.on('open-add-azubi-window', () => {
    openWindow('azubiAdd.html', 'addAzubiWindow', 600, 420);
});

ipcMain.on('open-edit-azubi-window', (_ev, id: number) => {
    openWindowWithQuery('editAzubi.html', 'editAzubiWindow', 820, 680, { id: String(id ?? '') });
});

ipcMain.on('open-add-itw-window', () => {
    openWindow('addItw.html', 'addItwWindow', 600, 420);
});

ipcMain.on('open-test-console-window', () => {
    openWindow('test-console.html', 'testConsoleWindow', 900, 600);
});

ipcMain.on('open-edit-itw-window', (_ev, id: number) => {
    openWindowWithQuery('editItw.html', 'editItwWindow', 620, 500, { id: String(id ?? '') });
});

ipcMain.on('open-add-rtw-window', () => {
    openWindow('addRtw.html', 'addRtwWindow', 960, 680);
});

ipcMain.on('open-add-nef-window', () => {
    openWindow('addNef.html', 'addNefWindow', 960, 680);
});

ipcMain.on('open-add-itw-vehicle-window', () => {
    openWindow('addItwVehicle.html', 'addItwVehicleWindow', 960, 680);
});

// App quit handler
ipcMain.on('quit-app', async () => {
    if (databaseAdapter) {
        await databaseAdapter.close();
    }
    app.quit();
});

// Globaler Focus-Sync für Windows: Wenn irgendein Fenster Betriebssystem-Fokus erhält,
// stellen wir sicher, dass Chromium die WebContents-Fokussierung aktiviert
app.on('browser-window-focus', (_event, win) => {
    try {
        if (win && !win.isDestroyed()) {
            win.webContents.focus();
        }
    } catch { }
});

ipcMain.on('window-focus-restore', (event) => {
    try {
        const win = BrowserWindow.fromWebContents(event.sender);
        if (win && !win.isDestroyed()) {
            win.webContents.focus();
        }
    } catch { }
});

// App event handlers
app.whenReady().then(async () => {
    // Enforce a Content-Security-Policy for all renderer responses to avoid
    // the Electron insecure-CSP warning. We set a reasonably strict policy
    // keeping 'unsafe-inline' for styles because some renderer pages rely on it.
    try {
        // Allow inline styles and data: images (for inline header image)
        // Keep scripts restricted to 'self'
        const csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;";
        session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
            const responseHeaders = details.responseHeaders || {};
            // Overwrite or set CSP header
            responseHeaders['Content-Security-Policy'] = [csp];
            callback({ responseHeaders });
        });
    } catch (e) {
        // Fehler ignorieren
    }

    // 1. Prüfe IMMER zuerst auf eine lokale Konfigurationsdatei (neben der Exe) und erzwinge deren Nutzung
    // Das ermöglicht es, durch Ablegen einer db-config.json neben der App den Datenbank-Pfad vorzugeben (z.B. für USB-Stick)

    // Check CLI arguments for auto-login
    // Format: ... RD-Plan.exe -h383392 ...
    const args = process.argv;
    const personnelArg = args.find(arg => arg.startsWith('-h'));
    const personnelNumber = personnelArg ? personnelArg.substring(2) : null;
    const skipSplash = !!personnelNumber;

    // Splash Screen anzeigen (nur wenn kein Auto-Login)
    if (!skipSplash) {
        createSplashScreen();
        updateSplashStatus('RD-Plan wird gestartet...', 'Initialisierung...');
    }

    try {
        if (!skipSplash) updateSplashStatus('Konfiguration wird geladen...', 'Prüfe Datenbank-Pfad...');
        const globalCfgPath = getGlobalDbConfigPath();
        if (globalCfgPath) {
            const dir = readDbDirFromConfigFile(globalCfgPath);
            if (dir) {
                const userCfgPath = getDbConfigPath();
                // Prüfe ob sich der Pfad unterscheidet, um unnötige Schreibvorgänge zu vermeiden
                let currentDir = null;
                try {
                    if (fs.existsSync(userCfgPath)) {
                        currentDir = readDbDirFromConfigFile(userCfgPath);
                    }
                } catch { }

                if (currentDir !== dir) {
                    fs.mkdirSync(path.dirname(userCfgPath), { recursive: true });
                    fs.writeFileSync(userCfgPath, JSON.stringify({ dbDir: dir }, null, 2), 'utf-8');
                }
            }
        }
    } catch (e) {
        // Fehler ignorieren
    }

    // 2. Wenn (jetzt) keine DB-Konfiguration vorhanden ist, Setup-Assistent starten
    if (!hasDbConfig()) {
        openSetupWizard();
        return;
    }

    // WICHTIG: Datenbank initialisieren (kann bei Netzlaufwerk langsam sein)
    if (!skipSplash) updateSplashStatus('Datenbank wird geladen...', 'Dies kann bei Netzlaufwerken etwas dauern...');
    await ensureDatabaseAdapter();

    // Auto-Login Logik: Wenn Personalnummer übergeben wurde, versuchen einzuloggen
    if (personnelNumber) {
        console.log(`[Main] CLI Auto-Login Versuch für: ${personnelNumber}`);
        // Auth Service initialisieren (falls noch nicht geschehen durch ensureDatabaseAdapter -> initializeDatabaseManager -> initializeAuthService)
        // ensureDatabaseAdapter ruft initializeDatabaseManager auf, welches initializeAuthService aufruft?
        // Checken wir initializeDatabaseManager: importiert initializeAuthService aber wir rufen es hier explizit in createWindow auf.
        // Wir müssen sicherstellen, dass Auth Service bereit ist.

        try {
            // Sicherstellen dass Auth initialisiert ist
            let auth: ReturnType<typeof getAuthService>;
            try {
                auth = getAuthService();
            } catch {
                initializeAuthService(databaseAdapter!);
                auth = getAuthService();
            }

            // Login versuchen
            const result = await auth.login(personnelNumber);
            if (result.success) {
                console.log(`[Main] Auto-Login erfolgreich für ${personnelNumber}`);
            } else {
                console.error(`[Main] Auto-Login fehlgeschlagen für ${personnelNumber}: ${result.error}`);
            }
        } catch (e) {
            console.error(`[Main] Fehler bei Auto-Login:`, e);
        }
    }

    // Update-Prüfung und automatisches Update mit Backup
    try {
        if (!skipSplash) updateSplashStatus('Prüfe auf Updates...', 'Versionsprüfung läuft...');
        const updateMgr = getUpdateManager();
        const needsUpdate = await updateMgr.needsUpdate();

        if (needsUpdate) {
            if (!skipSplash) updateSplashStatus('Update wird installiert...', 'Bitte warten...');
            const result = await performUpdate();

            if (result.success) {
            } else {
                dialog.showErrorBox(
                    'Update-Fehler',
                    `Das Update konnte nicht durchgeführt werden:\n\n${result.message}\n\nDie Anwendung wird mit der vorherigen Version gestartet.`
                );
            }
        }
    } catch (error: any) {
        // Bei Fehler: Weiter mit normaler Initialisierung
    }

    if (!skipSplash) updateSplashStatus('Hauptfenster wird vorbereitet...', 'Fast fertig...');
    await createWindow(skipSplash);
});

// Roster Comments (Issue #22)
ipcMain.handle('roster-comment-personal-add', async (_event, personId: number, date: string, comment: string) => {
    const auth = getAuthService();
    const canWritePersonalComment = auth.checkPermission('kommentar_individuell', 'write') || auth.checkPermission('dienstplan', 'write');
    if (!canWritePersonalComment) {
        throw new Error('PERMISSION_DENIED: Keine Berechtigung für individuelle Kommentare (write)');
    }
    const currentUser = auth.getCurrentUser();
    const createdBy = currentUser?.personnelNumber || 'unknown';
    const adapter = await ensureDatabaseAdapter();
    await adapter.addPersonalComment(personId, date, comment, createdBy);
    return true;
});

ipcMain.handle('roster-comment-personal-delete', async (_event, personId: number, date: string) => {
    const auth = getAuthService();
    const canWritePersonalComment = auth.checkPermission('kommentar_individuell', 'write') || auth.checkPermission('dienstplan', 'write');
    if (!canWritePersonalComment) {
        throw new Error('PERMISSION_DENIED: Keine Berechtigung für individuelle Kommentare (write)');
    }
    const adapter = await ensureDatabaseAdapter();
    await adapter.deletePersonalComment(personId, date);
    return true;
});

ipcMain.handle('roster-comment-personal-get-month', async (_event, year: number, month: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getPersonalCommentsForMonth(year, month);
});

ipcMain.handle('roster-comment-global-add', async (_event, date: string, comment: string) => {
    const auth = getAuthService();
    const canWriteGlobalComment = auth.checkPermission('kommentar_global', 'write') || auth.checkPermission('dienstplan', 'write');
    if (!canWriteGlobalComment) {
        throw new Error('PERMISSION_DENIED: Keine Berechtigung für globale Kommentare (write)');
    }
    const currentUser = auth.getCurrentUser();
    const createdBy = currentUser?.personnelNumber || 'unknown';
    const adapter = await ensureDatabaseAdapter();
    await adapter.addGlobalComment(date, comment, createdBy);
    return true;
});

ipcMain.handle('roster-comment-global-delete', async (_event, date: string) => {
    const auth = getAuthService();
    const canWriteGlobalComment = auth.checkPermission('kommentar_global', 'write') || auth.checkPermission('dienstplan', 'write');
    if (!canWriteGlobalComment) {
        throw new Error('PERMISSION_DENIED: Keine Berechtigung für globale Kommentare (write)');
    }
    const adapter = await ensureDatabaseAdapter();
    await adapter.deleteGlobalComment(date);
    return true;
});

ipcMain.handle('roster-comment-global-get-month', async (_event, year: number, month: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getGlobalCommentsForMonth(year, month);
});

// Roster Day Restrictions (heute kein Tag / heute keine Nacht)
ipcMain.handle('roster-restriction-set', async (_event, personId: number, date: string, noTag: boolean, noNacht: boolean) => {
    const auth = getAuthService();
    const currentUser = auth.getCurrentUser();
    const canWriteRoster = auth.checkPermission('dienstplan', 'write') || auth.checkPermission('kommentar_individuell', 'write');
    const isSelf = currentUser && (currentUser.userId === personId || String(currentUser.personnelNumber) === String(personId));
    if (!canWriteRoster && !isSelf) {
        throw new Error('PERMISSION_DENIED: Keine Berechtigung zum Ändern von Tageseinschränkungen');
    }
    const adapter = await ensureDatabaseAdapter();
    await adapter.setDayRestriction(personId, date, !!noTag, !!noNacht);
    BrowserWindow.getAllWindows().forEach(win => {
        try {
            win.webContents.send('roster-restrictions-updated', { personId, date, noTag, noNacht });
        } catch { }
    });
    return true;
});

ipcMain.handle('roster-restriction-get-month', async (_event, year: number, month: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getDayRestrictionsForMonth(year, month);
});

ipcMain.handle('roster-restriction-get-date', async (_event, date: string) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getDayRestrictionsForDate(date);
});

// Year Carryovers (Jahresübertrag: Guthaben / noch zu fahrende Schichten)
ipcMain.handle('year-carryover-get', async (_event, year: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getYearCarryovers(year);
});

ipcMain.handle('year-carryover-get-for-person', async (_event, personId: number) => {
    const adapter = await ensureDatabaseAdapter();
    return await adapter.getYearCarryoversForPerson(personId);
});

ipcMain.handle('year-carryover-delete', async (_event, personId: number, year: number) => {
    const auth = getAuthService();
    const canWrite = auth.checkPermission('personal', 'write') || auth.checkPermission('dienstplan', 'write');
    if (!canWrite) {
        throw new Error('PERMISSION_DENIED: Keine Berechtigung zum Löschen von Jahresüberträgen');
    }
    const adapter = await ensureDatabaseAdapter();
    await adapter.deleteYearCarryover(personId, year);
    BrowserWindow.getAllWindows().forEach(win => {
        try {
            win.webContents.send('year-carryovers-updated', { personId, year });
        } catch { }
    });
    return true;
});

ipcMain.handle('year-carryover-set', async (_event, personId: number, year: number, carryoverShifts: number, carryoverTag?: number, carryoverNacht?: number, note?: string, carryoverWeekend?: number, carryoverOldShifts?: number | null, carryoverOldTag?: number, carryoverOldNacht?: number) => {
    const auth = getAuthService();
    const canWrite = auth.checkPermission('personal', 'write') || auth.checkPermission('dienstplan', 'write');
    if (!canWrite) {
        throw new Error('PERMISSION_DENIED: Keine Berechtigung zum Ändern von Jahresüberträgen');
    }
    const adapter = await ensureDatabaseAdapter();
    await adapter.setYearCarryover(
        personId,
        year,
        Number(carryoverShifts) || 0,
        Number(carryoverTag) || 0,
        Number(carryoverNacht) || 0,
        note || '',
        Number(carryoverWeekend) || 0,
        carryoverOldShifts === undefined || carryoverOldShifts === null ? undefined : Number(carryoverOldShifts),
        carryoverOldTag === undefined ? undefined : Number(carryoverOldTag) || 0,
        carryoverOldNacht === undefined ? undefined : Number(carryoverOldNacht) || 0
    );
    BrowserWindow.getAllWindows().forEach(win => {
        try {
            win.webContents.send('year-carryovers-updated', { personId, year });
        } catch { }
    });
    return true;
});

app.on('window-all-closed', async () => {
    if (databaseAdapter) {
        await databaseAdapter.close();
    }
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
    }
});