import { contextBridge, ipcRenderer } from 'electron';

ipcRenderer.setMaxListeners(100);

// Small helper to safely stringify arguments
function safeStringify(arg: any) {
    if (typeof arg === 'string') return arg;
    try {
        return JSON.stringify(arg);
    } catch (e) {
        try { return String(arg); } catch (_) { return '<unserializable>'; }
    }
}

// Forward basic console calls from renderer to main so they appear in the terminal
try {
    const _log = console.log.bind(console);
    console.log = (...args: any[]) => {
        try { ipcRenderer.send('renderer-log', { level: 'log', args: args.map(safeStringify) }); } catch (e) { }
        _log(...args);
    };
    const _warn = console.warn.bind(console);
    console.warn = (...args: any[]) => {
        try { ipcRenderer.send('renderer-log', { level: 'warn', args: args.map(safeStringify) }); } catch (e) { }
        _warn(...args);
    };
    const _error = console.error.bind(console);
    console.error = (...args: any[]) => {
        try { ipcRenderer.send('renderer-log', { level: 'error', args: args.map(safeStringify) }); } catch (e) { }
        _error(...args);
    };
} catch (e) {
    // ipcRenderer might not be available in some contexts
}

contextBridge.exposeInMainWorld('api', {
    // Auth
    authIsDevMode: () => ipcRenderer.invoke('auth-is-dev-mode'),
    authLogin: (personnelNumber: string) => ipcRenderer.invoke('auth-login', personnelNumber),
    authLogout: () => ipcRenderer.invoke('auth-logout'),
    authGetCurrentUser: () => ipcRenderer.invoke('auth-get-current-user'),
    authCheckPermission: (area: string, level: 'read' | 'write') => ipcRenderer.invoke('auth-check-permission', area, level),
    // Data
    getShifts: () => ipcRenderer.invoke('get-shifts'),
    getPersonnel: (includeInactive?: boolean, department?: string) => ipcRenderer.invoke('get-personnel', includeInactive === true, department),
    updateShift: (shift: any) => ipcRenderer.invoke('update-shift', shift),
    getSetting: (key: string) => ipcRenderer.invoke('get-setting', key),
    getRoles: () => ipcRenderer.invoke('get-roles'),
    saveRoles: (roles: any[]) => ipcRenderer.invoke('save-roles', roles),
    setSetting: (key: string, value: string) => ipcRenderer.invoke('set-setting', key, value),
    openSettingsWindow: () => ipcRenderer.send('open-settings-window'),
    onSettingsUpdated: (callback: () => void) => ipcRenderer.on('settings-updated', callback),
    offSettingsUpdated: (callback: () => void) => ipcRenderer.removeListener('settings-updated', callback),
    openPersonnelWindow: () => ipcRenderer.send('open-personnel-window'),
    openAddPersonWindow: () => ipcRenderer.send('open-add-person-window'),
    openEditPersonWindow: (id: number, tab?: string) => ipcRenderer.send('open-edit-person-window', id, tab),
    openConfirmDeleteWindow: (id: number, type: string = 'person') => ipcRenderer.send('open-confirm-delete-window', id, type),
    getPersonnelList: (includeInactive?: boolean, date?: string, department?: string, ignoreStartDate?: boolean) => ipcRenderer.invoke('get-personnel-list', includeInactive === true, date, department, ignoreStartDate === true),
    addPerson: (person: any) => ipcRenderer.invoke('add-person', person),
    updatePerson: (person: any) => ipcRenderer.invoke('update-person', person),
    deletePerson: (id: number) => ipcRenderer.invoke('delete-person', id),
    setPersonActive: (id: number, active: boolean) => ipcRenderer.invoke('set-person-active', id, active),
    updatePersonnelOrder: (order: number[]) => ipcRenderer.invoke('update-personnel-order', order),
    onPersonnelUpdated: (callback: () => void) => ipcRenderer.on('personnel-updated', callback),
    offPersonnelUpdated: (callback: () => void) => ipcRenderer.removeListener('personnel-updated', callback),
    getPerson: (id: number) => ipcRenderer.invoke('get-person', id),
    quitApp: () => ipcRenderer.send('quit-app'),
    openDutyRosterWindow: () => ipcRenderer.send('open-duty-roster-window'),
    getShiftTypes: () => ipcRenderer.invoke('get-shift-types'),
    addShiftType: (type: { code: string, description: string }) => ipcRenderer.invoke('add-shift-type', type),
    updateShiftType: (type: { id: number, code: string, description: string }) => ipcRenderer.invoke('update-shift-type', type),
    deleteShiftType: (id: number) => ipcRenderer.invoke('delete-shift-type', id),
    getDutyRoster: (year: number, department?: string) => ipcRenderer.invoke('get-duty-roster', year, department),
    setDutyRosterEntry: (entry: { personId: number, personType: string, date: string, value: string, type: string, department?: string, manualEdit?: boolean }) => ipcRenderer.invoke('set-duty-roster-entry', entry),
    bulkSetDutyRoster: (entries: any[]) => ipcRenderer.invoke('bulk-set-duty-roster', entries),
    clearDutyRosterYear: (year: number) => ipcRenderer.invoke('clear-duty-roster-year', year),
    clearDutyRosterMonth: (year: number, month: number) => ipcRenderer.invoke('clear-duty-roster-month', year, month),
    onBulkImportProgress: (cb: (ev: any, data: { processed: number; total: number }) => void) => ipcRenderer.on('bulk-import-progress', cb),
    offBulkImportProgress: (cb: (ev: any, data: { processed: number; total: number }) => void) => ipcRenderer.removeListener('bulk-import-progress', cb),
    onDutyRosterUpdated: (callback: (...args: any[]) => void) => ipcRenderer.on('duty-roster-updated', callback),
    offDutyRosterUpdated: (callback: (...args: any[]) => void) => ipcRenderer.removeListener('duty-roster-updated', callback),
    // Guests
    getGuestsForDate: (date: string, department?: string) => ipcRenderer.invoke('get-guests-for-date', date, department),
    getAllGuests: (department?: string) => ipcRenderer.invoke('get-all-guests', department),
    addGuest: (guest: { date: string; end_date?: string; endDate?: string; name: string; remark: string; department?: string }) => ipcRenderer.invoke('add-guest', guest),
    deleteGuest: (id: number) => ipcRenderer.invoke('delete-guest', id),
    onGuestsUpdated: (callback: () => void) => ipcRenderer.on('guests-updated', callback),
    offGuestsUpdated: (callback: () => void) => ipcRenderer.removeListener('guests-updated', callback),
    // System Info
    getSystemUsername: () => ipcRenderer.invoke('get-system-username'),
    openAzubiWindow: () => ipcRenderer.send('open-azubi-window'),
    getAzubiList: (includeInactiveOrDept?: boolean | string, department?: string) => ipcRenderer.invoke('get-azubi-list', includeInactiveOrDept, department),
    setAzubiActive: (id: number, active: boolean) => ipcRenderer.invoke('set-azubi-active', id, active),
    addAzubi: (azubi: any) => ipcRenderer.invoke('add-azubi', azubi),
    updateAzubi: (azubi: any) => ipcRenderer.invoke('update-azubi', azubi),
    deleteAzubi: (id: number) => ipcRenderer.invoke('delete-azubi', id),
    getAzubi: (id: number) => ipcRenderer.invoke('get-azubi', id),
    updateAzubiOrder: (order: number[]) => ipcRenderer.invoke('update-azubi-order', order),
    // Azubi Periods
    getAzubiPeriods: (azubiId: number) => ipcRenderer.invoke('get-azubi-periods', azubiId),
    getAllAzubiPeriods: () => ipcRenderer.invoke('get-all-azubi-periods'),
    addAzubiPeriod: (period: any) => ipcRenderer.invoke('add-azubi-period', period),
    updateAzubiPeriod: (id: number, period: any) => ipcRenderer.invoke('update-azubi-period', id, period),
    deleteAzubiPeriod: (id: number) => ipcRenderer.invoke('delete-azubi-period', id),
    // Qualification Periods
    getQualificationPeriods: (personId: number) => ipcRenderer.invoke('get-qualification-periods', personId),
    getAllQualificationPeriods: () => ipcRenderer.invoke('get-all-qualification-periods'),
    addQualificationPeriod: (period: any) => ipcRenderer.invoke('add-qualification-period', period),
    updateQualificationPeriod: (id: number, period: any) => ipcRenderer.invoke('update-qualification-period', id, period),
    deleteQualificationPeriod: (id: number) => ipcRenderer.invoke('delete-qualification-period', id),
    hasQualificationInMonth: (personId: number, qualType: string, yearMonth: string) => ipcRenderer.invoke('has-qualification-in-month', personId, qualType, yearMonth),
    validateQualificationForShift: (personId: number, shiftValue: string, date: string, cellType?: string) => ipcRenderer.invoke('validate-qualification-for-shift', personId, shiftValue, date, cellType),
    getActiveQualifications: (personId: number, yearMonth: string) => ipcRenderer.invoke('get-active-qualifications', personId, yearMonth),

    // Personnel Active Periods
    getPersonnelActivePeriods: (personId: number) => ipcRenderer.invoke('get-personnel-active-periods', personId),
    getAllPersonnelActivePeriods: () => ipcRenderer.invoke('get-all-personnel-active-periods'),
    addPersonnelActivePeriod: (period: any) => ipcRenderer.invoke('add-personnel-active-period', period),
    updatePersonnelActivePeriod: (id: number, period: any) => ipcRenderer.invoke('update-personnel-active-period', id, period),
    deletePersonnelActivePeriod: (id: number) => ipcRenderer.invoke('delete-personnel-active-period', id),
    isPersonnelActiveInMonth: (personId: number, yearMonth: string) => ipcRenderer.invoke('is-personnel-active-in-month', personId, yearMonth),
    // Personnel Department Periods
    getPersonnelDepartmentPeriods: (personId: number) => ipcRenderer.invoke('get-personnel-department-periods', personId),
    getAllPersonnelDepartmentPeriods: () => ipcRenderer.invoke('get-all-personnel-department-periods'),
    getUniqueDepartments: () => ipcRenderer.invoke('get-unique-departments'),
    addPersonnelDepartmentPeriod: (period: any) => ipcRenderer.invoke('add-personnel-department-period', period),
    updatePersonnelDepartmentPeriod: (period: any) => ipcRenderer.invoke('update-personnel-department-period', period),
    deletePersonnelDepartmentPeriod: (id: number) => ipcRenderer.invoke('delete-personnel-department-period', id),

    // Qualification Types Management  
    getQualificationTypes: (activeOnly?: boolean) => ipcRenderer.invoke('get-qualification-types', activeOnly),
    addQualificationType: (qualType: any) => ipcRenderer.invoke('add-qualification-type', qualType),
    updateQualificationType: (id: number, qualType: any) => ipcRenderer.invoke('update-qualification-type', id, qualType),
    deleteQualificationType: (id: number) => ipcRenderer.invoke('delete-qualification-type', id),
    getQualifiedPersonsForPosition: (position: string, date: string, cellType?: string) => ipcRenderer.invoke('get-qualified-persons-for-position', position, date, cellType),
    // Windows
    openAddAzubiWindow: () => ipcRenderer.send('open-add-azubi-window'),
    openEditAzubiWindow: (id: number) => ipcRenderer.send('open-edit-azubi-window', id),
    onAzubisUpdated: (callback: () => void) => ipcRenderer.on('azubis-updated', callback),
    offAzubisUpdated: (callback: () => void) => ipcRenderer.removeListener('azubis-updated', callback),
    // ITW doctors
    getItwDoctors: () => ipcRenderer.invoke('get-itw-doctors'),
    addItwDoctor: (doc: any) => ipcRenderer.invoke('add-itw-doctor', doc),
    updateItwDoctor: (doc: any) => ipcRenderer.invoke('update-itw-doctor', doc),
    deleteItwDoctor: (id: number) => ipcRenderer.invoke('delete-itw-doctor', id),
    updateItwDoctorOrder: (order: number[]) => ipcRenderer.invoke('update-itw-doctor-order', order),
    // Doctor Periods
    getDoctorPeriods: (doctorId: number) => ipcRenderer.invoke('get-doctor-periods', doctorId),
    getAllDoctorPeriods: () => ipcRenderer.invoke('get-all-doctor-periods'),
    addDoctorPeriod: (period: any) => ipcRenderer.invoke('add-doctor-period', period),
    updateDoctorPeriod: (id: number, period: any) => ipcRenderer.invoke('update-doctor-period', id, period),
    deleteDoctorPeriod: (id: number) => ipcRenderer.invoke('delete-doctor-period', id),
    onItwDoctorsUpdated: (callback: () => void) => ipcRenderer.on('itw-doctors-updated', callback),
    offItwDoctorsUpdated: (callback: () => void) => ipcRenderer.removeListener('itw-doctors-updated', callback),
    // ITW Vehicles
    getItwVehicles: () => ipcRenderer.invoke('get-itw-vehicles'),
    addItwVehicle: (v: any) => ipcRenderer.invoke('add-itw-vehicle', v),
    updateItwVehicle: (v: any) => ipcRenderer.invoke('update-itw-vehicle', v),
    deleteItwVehicle: (id: number) => ipcRenderer.invoke('delete-itw-vehicle', id),
    updateItwVehicleOrder: (order: number[]) => ipcRenderer.invoke('update-itw-vehicle-order', order),
    // ITW Vehicle Periods
    getItwVehiclePeriods: (vehicleId: number) => ipcRenderer.invoke('get-itw-vehicle-periods', vehicleId),
    getAllItwVehiclePeriods: () => ipcRenderer.invoke('get-all-itw-vehicle-periods'),
    addItwVehiclePeriod: (period: any) => ipcRenderer.invoke('add-itw-vehicle-period', period),
    updateItwVehiclePeriod: (period: any) => ipcRenderer.invoke('update-itw-vehicle-period', period),
    deleteItwVehiclePeriod: (id: number) => ipcRenderer.invoke('delete-itw-vehicle-period', id),
    openAddItwVehicleWindow: () => ipcRenderer.send('open-add-itw-vehicle-window'),
    // RTW/NEF vehicles
    getRtwVehicles: (year?: number) => ipcRenderer.invoke('get-rtw-vehicles', year),
    addRtwVehicle: (v: any) => ipcRenderer.invoke('add-rtw-vehicle', v),
    updateRtwVehicle: (v: any) => ipcRenderer.invoke('update-rtw-vehicle', v),
    deleteRtwVehicle: (id: number) => ipcRenderer.invoke('delete-rtw-vehicle', id),
    updateRtwVehicleOrder: (order: number[]) => ipcRenderer.invoke('update-rtw-vehicle-order', order),
    getNefVehicles: (year?: number) => ipcRenderer.invoke('get-nef-vehicles', year),
    addNefVehicle: (v: any) => ipcRenderer.invoke('add-nef-vehicle', v),
    updateNefVehicle: (v: any) => ipcRenderer.invoke('update-nef-vehicle', v),
    deleteNefVehicle: (id: number) => ipcRenderer.invoke('delete-nef-vehicle', id),
    updateNefVehicleOrder: (order: number[]) => ipcRenderer.invoke('update-nef-vehicle-order', order),
    setNefOccupancy: (id: number, mode: '24h' | 'tag') => ipcRenderer.invoke('set-nef-occupancy', id, mode),
    openAddRtwWindow: () => ipcRenderer.send('open-add-rtw-window'),
    openAddNefWindow: () => ipcRenderer.send('open-add-nef-window'),
    onVehiclesUpdated: (callback: () => void) => ipcRenderer.on('vehicles-updated', callback),
    offVehiclesUpdated: (callback: () => void) => ipcRenderer.removeListener('vehicles-updated', callback),
    // Vehicle Positions
    getVehiclePositions: (vehicleType: string, vehicleId: number) => ipcRenderer.invoke('get-vehicle-positions', vehicleType, vehicleId),
    getVehiclePositionsWithQualifications: (vehicleType: string, vehicleId: number) => ipcRenderer.invoke('get-vehicle-positions-with-qualifications', vehicleType, vehicleId),
    addVehiclePosition: (position: any) => ipcRenderer.invoke('add-vehicle-position', position),
    updateVehiclePosition: (position: any) => ipcRenderer.invoke('update-vehicle-position', position),
    deleteVehiclePosition: (id: number) => ipcRenderer.invoke('delete-vehicle-position', id),
    updateVehiclePositionOrder: (order: number[]) => ipcRenderer.invoke('update-vehicle-position-order', order),
    // Vehicle monthly activation (deprecated - use vehicle periods)
    getRtwVehicleActivations: (year: number) => ipcRenderer.invoke('get-rtw-vehicle-activations', year),
    setRtwVehicleActivation: (vehicleId: number, year: number, month: number, enabled: boolean) => ipcRenderer.invoke('set-rtw-vehicle-activation', vehicleId, year, month, enabled),
    getNefVehicleActivations: (year: number) => ipcRenderer.invoke('get-nef-vehicle-activations', year),
    setNefVehicleActivation: (vehicleId: number, year: number, month: number, enabled: boolean) => ipcRenderer.invoke('set-nef-vehicle-activation', vehicleId, year, month, enabled),
    // RTW Vehicle Periods
    getRtwVehiclePeriods: (vehicleId: number) => ipcRenderer.invoke('get-rtw-vehicle-periods', vehicleId),
    getAllRtwVehiclePeriods: () => ipcRenderer.invoke('get-all-rtw-vehicle-periods'),
    addRtwVehiclePeriod: (period: any) => ipcRenderer.invoke('add-rtw-vehicle-period', period),
    updateRtwVehiclePeriod: (period: any) => ipcRenderer.invoke('update-rtw-vehicle-period', period),
    deleteRtwVehiclePeriod: (id: number) => ipcRenderer.invoke('delete-rtw-vehicle-period', id),
    // NEF Vehicle Periods
    getNefVehiclePeriods: (vehicleId: number) => ipcRenderer.invoke('get-nef-vehicle-periods', vehicleId),
    getAllNefVehiclePeriods: () => ipcRenderer.invoke('get-all-nef-vehicle-periods'),
    addNefVehiclePeriod: (period: any) => ipcRenderer.invoke('add-nef-vehicle-period', period),
    updateNefVehiclePeriod: (period: any) => ipcRenderer.invoke('update-nef-vehicle-period', period),
    deleteNefVehiclePeriod: (id: number) => ipcRenderer.invoke('delete-nef-vehicle-period', id),
    // Vehicle Special Days & Peak Coverage
    getVehicleSpecialDays: (vehicleType: string, vehicleId: number) => ipcRenderer.invoke('get-vehicle-special-days', vehicleType, vehicleId),
    getAllVehicleSpecialDays: (year?: number) => ipcRenderer.invoke('get-all-vehicle-special-days', year),
    setVehicleSpecialDays: (vehicleType: string, vehicleId: number, specialDays: any[]) => ipcRenderer.invoke('set-vehicle-special-days', vehicleType, vehicleId, specialDays),
    setVehiclePeriods: (vehicleType: string, vehicleId: number, periods: any[]) => ipcRenderer.invoke('set-vehicle-periods', vehicleType, vehicleId, periods),
    // Holidays
    getHolidaysForYear: (year: number) => ipcRenderer.invoke('get-holidays', year),
    setHolidaysForYear: (year: number, dates: { date: string, name?: string }[]) => ipcRenderer.invoke('set-holidays', year, dates),
    addHoliday: (date: string, name?: string) => ipcRenderer.invoke('add-holiday', date, name ?? ''),
    deleteHoliday: (date: string) => ipcRenderer.invoke('delete-holiday', date),
    // ITW Patterns
    getItwPatterns: (department?: string) => ipcRenderer.invoke('get-itw-patterns', department),
    setItwPatterns: (patterns: { startDate: string, pattern: string, department?: string }[]) => ipcRenderer.invoke('set-itw-patterns', patterns),
    generateItwPlanningsForYear: (year: number) => ipcRenderer.invoke('generate-itw-plannings-for-year', year),
    // Department Patterns
    getDeptPatterns: () => ipcRenderer.invoke('get-dept-patterns'),
    setDeptPatterns: (patterns: { startDate: string, pattern: string }[]) => ipcRenderer.invoke('set-dept-patterns', patterns),
    // File dialogs & roster import
    showOpenDialog: (options: any) => ipcRenderer.invoke('show-open-dialog', options),
    showSaveDialog: (options: any) => ipcRenderer.invoke('show-save-dialog', options),
    showMessageBox: (options: any) => ipcRenderer.invoke('show-message-box', options),
    createDatabaseBackup: (opts?: { year?: number; month?: number }) => ipcRenderer.invoke('create-database-backup', opts),
    getDatabaseSummary: (year?: number, month?: number) => ipcRenderer.invoke('get-database-summary', year, month),
    listBackups: (limit?: number) => ipcRenderer.invoke('list-backups', limit),
    getBackupSummary: (backupDir: string, year?: number, month?: number) => ipcRenderer.invoke('get-backup-summary', backupDir, year, month),
    restoreBackup: (backupDir: string) => ipcRenderer.invoke('restore-backup', backupDir),
    importBackup: (backupDbPath: string, options?: { personnel?: boolean; assignments?: boolean; qualifications?: boolean; individualSettings?: boolean; dutyRoster?: boolean; replaceExisting?: boolean }) => ipcRenderer.invoke('import-backup', backupDbPath, options),
    // Update Management
    getCurrentVersion: () => ipcRenderer.invoke('get-current-version'),
    createManualBackup: (label: string) => ipcRenderer.invoke('create-manual-backup', label),
    checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
    performManualUpdate: () => ipcRenderer.invoke('perform-manual-update'),
    // Roster Import
    importDutyRoster: (filePath: string, year: number, month?: number | { start: number, end: number }, options?: { mappings?: Record<string, number> }) => ipcRenderer.invoke('import-duty-roster', filePath, year, month, options),
    previewDutyRoster: (filePath: string, year: number, month?: number) => ipcRenderer.invoke('preview-duty-roster-import', filePath, year, month),
    // Year Plannings
    getYearPlannings: () => ipcRenderer.invoke('get-year-plannings'),
    getYearPlanningForYear: (year: number, department?: string) => ipcRenderer.invoke('get-year-planning-for-year', year, department),
    saveYearPlannings: (plannings: { year: number; filePath: string; department?: string }[]) => ipcRenderer.invoke('save-year-plannings', plannings),
    deleteYearPlanning: (year: number) => ipcRenderer.invoke('delete-year-planning', year),
    // Shift Transfers (Issue #21)
    getShiftTransfers: (year?: number, month?: number) => ipcRenderer.invoke('get-shift-transfers', year, month),
    addShiftTransfer: (transfer: any) => ipcRenderer.invoke('add-shift-transfer', transfer),
    updateShiftTransfer: (id: number, transfer: any) => ipcRenderer.invoke('update-shift-transfer', id, transfer),
    deleteShiftTransfer: (id: number) => ipcRenderer.invoke('delete-shift-transfer', id),
    // Roster Comments (Issue #22)
    addPersonalComment: (personId: number, date: string, comment: string) => ipcRenderer.invoke('roster-comment-personal-add', personId, date, comment),
    deletePersonalComment: (personId: number, date: string) => ipcRenderer.invoke('roster-comment-personal-delete', personId, date),
    getPersonalCommentsForMonth: (year: number, month: number) => ipcRenderer.invoke('roster-comment-personal-get-month', year, month),
    addGlobalComment: (date: string, comment: string) => ipcRenderer.invoke('roster-comment-global-add', date, comment),
    deleteGlobalComment: (date: string) => ipcRenderer.invoke('roster-comment-global-delete', date),
    getGlobalCommentsForMonth: (year: number, month: number) => ipcRenderer.invoke('roster-comment-global-get-month', year, month),
    // Roster Day Restrictions (heute kein Tag / heute keine Nacht)
    setDayRestriction: (personId: number, date: string, noTag: boolean, noNacht: boolean) => ipcRenderer.invoke('roster-restriction-set', personId, date, noTag, noNacht),
    getDayRestrictionsForMonth: (year: number, month: number) => ipcRenderer.invoke('roster-restriction-get-month', year, month),
    getDayRestrictionsForDate: (date: string) => ipcRenderer.invoke('roster-restriction-get-date', date),
    onRosterRestrictionsUpdated: (callback: (data: any) => void) => ipcRenderer.on('roster-restrictions-updated', (_event, data) => callback(data)),
    offRosterRestrictionsUpdated: (callback: (data: any) => void) => ipcRenderer.removeListener('roster-restrictions-updated', (_event, data) => callback(data)),
    // Year Carryovers (Jahresübertrag: Guthaben / noch zu fahrende Schichten)
    getYearCarryovers: (year: number) => ipcRenderer.invoke('year-carryover-get', year),
    getYearCarryoversForPerson: (personId: number) => ipcRenderer.invoke('year-carryover-get-for-person', personId),
    deleteYearCarryover: (personId: number, year: number) => ipcRenderer.invoke('year-carryover-delete', personId, year),
    setYearCarryover: (personId: number, year: number, carryoverShifts: number, carryoverTag?: number, carryoverNacht?: number, note?: string, carryoverWeekend?: number, carryoverOldShifts?: number | null, carryoverOldTag?: number, carryoverOldNacht?: number) => ipcRenderer.invoke('year-carryover-set', personId, year, carryoverShifts, carryoverTag, carryoverNacht, note, carryoverWeekend, carryoverOldShifts, carryoverOldTag, carryoverOldNacht),
    onYearCarryoversUpdated: (callback: (data: any) => void) => ipcRenderer.on('year-carryovers-updated', (_event, data) => callback(data)),
    offYearCarryoversUpdated: (callback: (data: any) => void) => ipcRenderer.removeListener('year-carryovers-updated', (_event, data) => callback(data)),
    openItwWindow: () => ipcRenderer.send('open-itw-window'),
    openVehiclesWindow: () => ipcRenderer.send('open-vehicles-window'),
    openValuesWindow: () => ipcRenderer.send('open-values-window'),
    openAddItwWindow: () => ipcRenderer.send('open-add-itw-window'),
    openTestConsoleWindow: () => ipcRenderer.send('open-test-console-window'),
    openEditItwWindow: (id: number) => ipcRenderer.send('open-edit-itw-window', id),
    onItwUpdated: (callback: () => void) => ipcRenderer.on('itw-updated', callback),
    offItwUpdated: (callback: () => void) => ipcRenderer.removeListener('itw-updated', callback),
    // Utils
    clearSlotAssignments: () => ipcRenderer.invoke('clear-slot-assignments'),
    assignSlot: (entry: { personId: number, personType: string, date: string, slotType: string }) => ipcRenderer.invoke('assign-slot', entry),
    // ITW Feature
    getItwPhaseAssignments: (startDate?: string) => ipcRenderer.invoke('get-itw-phase-assignments', startDate),
    addItwPhaseAssignment: (startDate: string, personId: number, role: string) => ipcRenderer.invoke('add-itw-phase-assignment', startDate, personId, role),
    removeItwPhaseAssignment: (startDate: string, personId: number) => ipcRenderer.invoke('remove-itw-phase-assignment', startDate, personId),
    getItwDutyRoster: (year: number) => ipcRenderer.invoke('get-itw-duty-roster', year),
    setItwDutyRosterEntry: (entry: { personId: number; personType?: string; date: string; value: string; type: string; manual_edit?: number }) => ipcRenderer.invoke('set-itw-duty-roster-entry', entry),
    // Diagnostics
    getDiagnostics: () => ipcRenderer.invoke('get-diagnostics'),
    testQualificationPeriods: () => ipcRenderer.invoke('test-qualification-periods'),
    // DB config
    getDbConfig: () => ipcRenderer.invoke('get-db-config'),
    setDbDir: (dir: string) => ipcRenderer.invoke('set-db-dir', dir),
    setItwDatabaseConnection: (connectionString: string) => ipcRenderer.invoke('set-itw-database-connection', connectionString),
    // Audit logs
    getAuditLogs: (filters?: { year?: number; month?: number }) => ipcRenderer.invoke('get-audit-logs', filters),
    // Setup wizard
    getSetupDefaults: () => ipcRenderer.invoke('get-setup-defaults'),
    testDirWritable: (dir: string) => ipcRenderer.invoke('test-dir-writable', dir),
    finalizeSetup: (dir: string) => ipcRenderer.invoke('finalize-setup', dir),
    notifyAllUpdated: () => ipcRenderer.invoke('notify-all-updated'),
    exportHtmlToPdf: (options: { html: string; title?: string; defaultFileName?: string; landscape?: boolean }) => ipcRenderer.invoke('export-html-to-pdf', options),
});

// Ergänze für Electron Dialog API
contextBridge.exposeInMainWorld('electronAPI', {
    invoke: (channel: string, ...args: any[]) => ipcRenderer.invoke(channel, ...args),
    on: (channel: string, callback: (...args: any[]) => void) => {
        // Whitelist für erlaubte Channels
        const validChannels = ['splash-status', 'splash-version', 'duty-roster-updated', 'personnel-updated', 'vehicles-updated', 'settings-updated', 'azubis-updated', 'itw-updated', 'guests-updated', 'holidays-updated'];
        if (validChannels.includes(channel)) {
            ipcRenderer.on(channel, (_event, ...args) => callback(...args));
        }
    }
});

// Windows Focus-Restore & Input-Aktivierung nach App-Wechsel (z. B. Alt+Tab zu Word/Excel):
if (typeof window !== 'undefined') {
    // 1. Wenn das Fenster wieder aktiv wird, Main-Prozess zur WebContents-Fokussierung auffordern
    window.addEventListener('focus', () => {
        try {
            ipcRenderer.send('window-focus-restore');
            if (document.activeElement && typeof (document.activeElement as HTMLElement).focus === 'function') {
                (document.activeElement as HTMLElement).focus();
            }
        } catch { }
    });

    // 2. Klick-Absicherung: Klicks auf Eingabefelder (oder zugehörige <label>) erzwingen sofort den DOM-Fokus,
    // falls Chromium nach dem Reaktivieren auf Windows das native Fokussieren im Klick-Event verschluckt hat.
    const ensureInputFocus = (e: MouseEvent | PointerEvent) => {
        try {
            const target = e.target as HTMLElement | null;
            if (!target) return;
            const tag = target.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
                if (document.activeElement !== target) {
                    target.focus();
                }
                return;
            }
            const label = target.closest('label');
            if (label) {
                const input = label.querySelector('input, textarea, select') as HTMLElement | null;
                if (input && document.activeElement !== input) {
                    input.focus();
                }
            }
        } catch { }
    };

    window.addEventListener('pointerdown', ensureInputFocus as any, true);
    window.addEventListener('mousedown', ensureInputFocus, true);
}