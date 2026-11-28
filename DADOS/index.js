process.chdir(__dirname);
require('./core/waBackend').installBackend();
require('./MÓDULOS/functions/terminalLogger').installOutputEffects();
const { startBotWithRecovery } = require("./core/startBot");

startBotWithRecovery();
