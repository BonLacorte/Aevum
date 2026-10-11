// Test-only portable signal delivery (Windows kill does not dispatch POSIX signals).
import '../../src/main';
process.on('message', (message) => {
  if (message === 'SIGTERM' || message === 'SIGINT') process.emit(message);
});
process.channel?.unref();
