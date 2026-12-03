const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const os = require('os');

function hasStm32LdFile(dir) {
    if (fs.existsSync(path.join(dir, 'linker.ld'))) {
        return true;
    }
    if (!fs.existsSync(path.join(dir, 'Makefile'))) {
        return false;
    }
    try {
        const entries = fs.readdirSync(dir);
        return entries.some((name) => name.toLowerCase().endsWith('.ld'));
    } catch {
        return false;
    }
}

function findProjectDirUpwards(startDir, stopDir) {
    let cur = path.resolve(startDir);
    const limit = path.resolve(stopDir);
    while (true) {
        if (hasStm32LdFile(cur)) {
            return cur;
        }
        if (cur === limit || path.dirname(cur) === cur) {
            return undefined;
        }
        cur = path.dirname(cur);
    }
}

function getActiveStm32Project() {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders || folders.length === 0) {
        return undefined;
    }
    const activeUri = vscode.window.activeTextEditor?.document.uri;
    if (activeUri && activeUri.scheme === 'file') {
        const owner = vscode.workspace.getWorkspaceFolder(activeUri);
        if (owner) {
            const found = findProjectDirUpwards(path.dirname(activeUri.fsPath), owner.uri.fsPath);
            if (found) {
                return { workspaceFolder: owner, projectDir: found };
            }
        }
    }
    for (const f of folders) {
        if (hasStm32LdFile(f.uri.fsPath)) {
            return { workspaceFolder: f, projectDir: f.uri.fsPath };
        }
    }
    return undefined;
}

function checkMakefileReady(projectDir) {
    const mk = path.join(projectDir, 'Makefile');
    if (!fs.existsSync(mk)) {
        vscode.window.showWarningMessage('Makefile not found in this STM32 project.');
        return false;
    }
    if (fs.statSync(mk).size === 0) {
        vscode.window.showWarningMessage('Makefile is empty (0 bytes). Add build rules before running Build/Flash.');
        return false;
    }
    return true;
}

function makefileHasFlashTarget(projectDir) {
    try {
        const txt = fs.readFileSync(path.join(projectDir, 'Makefile'), 'utf8');
        return /^flash\s*:/m.test(txt);
    } catch {
        return false;
    }
}

function findFirstElf(projectDir) {
    const buildDir = path.join(projectDir, 'build');
    if (!fs.existsSync(buildDir)) {
        return undefined;
    }
    try {
        const files = fs.readdirSync(buildDir);
        const preferred = files.find((f) => f === 'firmware.elf') || files.find((f) => f.endsWith('.elf'));
        return preferred ? `build/${preferred}` : undefined;
    } catch {
        return undefined;
    }
}

function detectOpenOcdTargetCfg(projectDir) {
    try {
        const entries = fs.readdirSync(projectDir).join(' ') + ' ' +
            fs.readFileSync(path.join(projectDir, 'Makefile'), 'utf8');
        if (/stm32f4|cortex-m4/i.test(entries)) {
            return 'target/stm32f4x.cfg';
        }
        if (/stm32f1|cortex-m3/i.test(entries)) {
            return 'target/stm32f1x.cfg';
        }
    } catch {
        // fallback handled by caller
    }
    return undefined;
}

async function runShellTask(proj, preferredLabel, commandLine, problemMatchers) {
    const { workspaceFolder, projectDir } = proj;
    if (path.resolve(projectDir) === path.resolve(workspaceFolder.uri.fsPath)) {
        const tasks = await vscode.tasks.fetchTasks();
        const targetUri = workspaceFolder.uri.toString();
        const existing = tasks.find(
            (t) =>
                t.name === preferredLabel &&
                t.scope &&
                typeof t.scope === 'object' &&
                t.scope.uri &&
                t.scope.uri.toString() === targetUri
        );
        if (existing) {
            await vscode.tasks.executeTask(existing);
            return;
        }
    }
    const task = new vscode.Task(
        { type: 'shell', label: preferredLabel },
        workspaceFolder,
        preferredLabel,
        'STM32',
        new vscode.ShellExecution(commandLine, { cwd: projectDir }),
        problemMatchers
    );
    task.presentationOptions = {
        reveal: vscode.TaskRevealKind.Always,
        panel: vscode.TaskPanelKind.Shared,
        clear: true
    };
    await vscode.tasks.executeTask(task);
}

async function pickParentFolder() {
    const cfgDir = vscode.workspace
        .getConfiguration('stm32Baremetal')
        .get('defaultProjectsDir', '')
        .trim();

    const home = os.homedir();
    const embeddedDir = path.join(home, 'embedded');
    const defaultDir = cfgDir
        ? path.resolve(cfgDir.replace(/^~(?=$|[\\/])/, home))
        : fs.existsSync(embeddedDir)
            ? embeddedDir
            : path.join(home, 'stm32-projects');

    const items = [];
    if (cfgDir) {
        items.push({
            label: `$(folder) ${defaultDir}`,
            description: 'Configured stm32Baremetal.defaultProjectsDir',
            dirPath: defaultDir
        });
    } else {
        items.push({
            label: `$(folder) ${defaultDir}`,
            description: 'Default STM32 projects directory',
            dirPath: defaultDir
        });
    }

    const activeFolder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (activeFolder) {
        const wsParent = path.dirname(activeFolder);
        if (path.resolve(wsParent) !== path.resolve(defaultDir)) {
            items.push({
                label: `$(root-folder) ${wsParent}`,
                description: 'Next to current open project',
                dirPath: wsParent
            });
        }
    }

    items.push({
        label: '$(folder-opened) Browse...',
        description: 'Choose another parent folder',
        browse: true
    });

    const picked = await vscode.window.showQuickPick(items, {
        title: 'STM32: Choose Parent Folder',
        placeHolder: 'Where should the new project folder be created?'
    });
    if (!picked) {
        return undefined;
    }

    if (picked.browse) {
        const chosen = await vscode.window.showOpenDialog({
            canSelectFolders: true,
            canSelectFiles: false,
            canSelectMany: false,
            defaultUri: vscode.Uri.file(fs.existsSync(defaultDir) ? defaultDir : home),
            openLabel: 'Create Project Here'
        });
        return chosen && chosen[0] ? chosen[0].fsPath : undefined;
    }

    return picked.dirPath;
}

function scaffoldProject(extensionPath, chip, destDir) {
    const templateDir = path.join(extensionPath, 'assets', 'templates', chip);
    const cmsisCoreSrc = path.join(extensionPath, 'assets', 'cmsis', 'core');
    const cmsisDevSrc = path.join(extensionPath, 'assets', 'cmsis', chip === 'f103' ? 'f1' : 'f4');

    if (!fs.existsSync(templateDir)) {
        throw new Error(`Bundled template missing: ${templateDir}`);
    }

    fs.mkdirSync(destDir, { recursive: true });
    fs.cpSync(templateDir, destDir, { recursive: true });

    const cmsisDest = path.join(destDir, 'cmsis');
    fs.mkdirSync(cmsisDest, { recursive: true });
    fs.cpSync(cmsisCoreSrc, path.join(cmsisDest, 'core'), { recursive: true });
    fs.cpSync(cmsisDevSrc, path.join(cmsisDest, 'device'), { recursive: true });
}

async function cmdNewProject(context) {
    const pick = await vscode.window.showQuickPick(
        [
            {
                label: 'f103',
                description: 'Blue Pill — STM32F103C8 (Cortex-M3)',
                detail: '64K Flash, 20K RAM, CMSIS STM32F103xB, OpenOCD stm32f1x, STM32F103.svd'
            },
            {
                label: 'f407',
                description: 'STM32F407VET6 (Cortex-M4 + FPU)',
                detail: '512K Flash, 128K RAM + 64K CCM, CMSIS STM32F407xx, OpenOCD stm32f4x, STM32F407.svd'
            }
        ],
        {
            title: 'STM32: New Bare-Metal Project',
            placeHolder: 'Select STM32 target chip'
        }
    );
    if (!pick) {
        return;
    }

    const parentDir = await pickParentFolder();
    if (!parentDir) {
        return;
    }

    const name = await vscode.window.showInputBox({
        title: `New ${pick.label.toUpperCase()} Project`,
        prompt: `Project folder name inside: ${parentDir}`,
        placeHolder: 'e.g. bai2_pwm',
        validateInput: (val) => {
            const trimmed = val.trim();
            if (!trimmed) {
                return 'Project name cannot be empty';
            }
            if (/[\s/\\:*?"<>|]/.test(trimmed)) {
                return 'Avoid spaces or special path characters';
            }
            const dest = path.join(parentDir, trimmed);
            if (fs.existsSync(dest)) {
                return `Folder '${trimmed}' already exists in ${parentDir}`;
            }
            return null;
        }
    });
    if (!name) {
        return;
    }

    const projectName = name.trim();
    const destDir = path.join(parentDir, projectName);

    try {
        scaffoldProject(context.extensionPath, pick.label, destDir);
    } catch (err) {
        vscode.window.showErrorMessage(`Failed to create project: ${err.message}`);
        return;
    }

    const openMode = await vscode.window.showQuickPick(
        [
            { label: 'Open in Current Window', newWindow: false },
            { label: 'Open in New Window', newWindow: true }
        ],
        {
            title: `Created '${projectName}' (${pick.label.toUpperCase()} + CMSIS)`,
            placeHolder: 'How would you like to open the project?'
        }
    );
    if (!openMode) {
        return;
    }

    await vscode.commands.executeCommand(
        'vscode.openFolder',
        vscode.Uri.file(destDir),
        { forceNewWindow: openMode.newWindow }
    );
}

async function cmdBuild() {
    const proj = getActiveStm32Project();
    if (!proj) {
        vscode.window.showWarningMessage('Open an STM32 project folder (with linker.ld or Makefile + *.ld) first.');
        return;
    }
    if (!checkMakefileReady(proj.projectDir)) {
        return;
    }
    await runShellTask(proj, 'Build', 'make', ['$gcc']);
}

async function cmdRun() {
    const proj = getActiveStm32Project();
    if (!proj) {
        vscode.window.showWarningMessage('Open an STM32 project folder (with linker.ld or Makefile + *.ld) first.');
        return;
    }
    if (!checkMakefileReady(proj.projectDir)) {
        return;
    }

    if (makefileHasFlashTarget(proj.projectDir)) {
        await runShellTask(proj, 'Flash & Run (ST-Link)', 'make flash', []);
        return;
    }

    // Fallback for CubeMX-generated Makefiles that have no `flash:` rule
    const elf = findFirstElf(proj.projectDir);
    if (!elf) {
        vscode.window.showWarningMessage('No flash target in Makefile and no build/*.elf found. Run Build first.');
        return;
    }

    let targetCfg = detectOpenOcdTargetCfg(proj.projectDir);
    if (!targetCfg) {
        const picked = await vscode.window.showQuickPick(
            [
                { label: 'target/stm32f4x.cfg', description: 'STM32F4xx (Cortex-M4)' },
                { label: 'target/stm32f1x.cfg', description: 'STM32F1xx (Cortex-M3)' }
            ],
            { title: 'Select OpenOCD Target for CubeMX Project' }
        );
        if (!picked) {
            return;
        }
        targetCfg = picked.label;
    }

    await runShellTask(
        proj,
        'Flash & Run (ST-Link)',
        `make && openocd -f interface/stlink.cfg -f ${targetCfg} -c "program ${elf} verify reset exit"`,
        ['$gcc']
    );
}

async function cmdClean() {
    const proj = getActiveStm32Project();
    if (!proj) {
        vscode.window.showWarningMessage('Open an STM32 project folder (with linker.ld or Makefile + *.ld) first.');
        return;
    }
    if (!checkMakefileReady(proj.projectDir)) {
        return;
    }
    await runShellTask(proj, 'Clean', 'make clean', []);
}

async function cmdDebug() {
    const proj = getActiveStm32Project();
    if (!proj) {
        vscode.window.showWarningMessage('Open an STM32 project folder (with linker.ld or Makefile + *.ld) first.');
        return;
    }
    if (!checkMakefileReady(proj.projectDir)) {
        return;
    }
    if (!vscode.extensions.getExtension('marus25.cortex-debug')) {
        vscode.window.showWarningMessage(
            'Cortex-Debug extension (marus25.cortex-debug) is required for Debug. Install it from Extensions Marketplace.'
        );
        return;
    }
    const configs = vscode.workspace
        .getConfiguration('launch', proj.workspaceFolder.uri)
        .get('configurations', []);
    const dbg = configs.find((c) => c.type === 'cortex-debug') || configs[0];
    if (!dbg) {
        vscode.window.showWarningMessage(
            'Missing .vscode/launch.json (Cortex-Debug configuration) in this workspace.'
        );
        return;
    }
    await vscode.debug.startDebugging(proj.workspaceFolder, dbg.name);
}

function activate(context) {
    const btnBuild = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 1000);
    btnBuild.text = '$(tools) Build';
    btnBuild.tooltip = 'STM32: Build firmware (make)';
    btnBuild.command = 'stm32.build';

    const btnRun = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 999);
    btnRun.text = '$(play) Flash';
    btnRun.tooltip = 'STM32: Flash & Run via ST-Link';
    btnRun.command = 'stm32.run';

    const btnDebug = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 998);
    btnDebug.text = '$(debug-alt) Debug';
    btnDebug.tooltip = 'STM32: Start Debug (ST-Link + Cortex-Debug)';
    btnDebug.command = 'stm32.debug';

    const btnClean = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 997);
    btnClean.text = '$(trash) Clean';
    btnClean.tooltip = 'STM32: Clean build/ (make clean)';
    btnClean.command = 'stm32.clean';

    const refreshButtons = () => {
        const show = Boolean(getActiveStm32Project());
        vscode.commands.executeCommand('setContext', 'stm32.isProject', show);
        if (show) {
            btnBuild.show();
            btnRun.show();
            btnDebug.show();
            btnClean.show();
        } else {
            btnBuild.hide();
            btnRun.hide();
            btnDebug.hide();
            btnClean.hide();
        }
    };

    const watcher = vscode.workspace.createFileSystemWatcher('**/*.{ld,Makefile}');

    refreshButtons();

    context.subscriptions.push(
        btnBuild,
        btnRun,
        btnDebug,
        btnClean,
        watcher,
        watcher.onDidCreate(refreshButtons),
        watcher.onDidDelete(refreshButtons),
        vscode.commands.registerCommand('stm32.newProject', () => cmdNewProject(context)),
        vscode.commands.registerCommand('stm32.build', cmdBuild),
        vscode.commands.registerCommand('stm32.run', cmdRun),
        vscode.commands.registerCommand('stm32.debug', cmdDebug),
        vscode.commands.registerCommand('stm32.clean', cmdClean),
        vscode.workspace.onDidChangeWorkspaceFolders(refreshButtons),
        vscode.window.onDidChangeActiveTextEditor(refreshButtons)
    );
}

function deactivate() {}

module.exports = { activate, deactivate };
