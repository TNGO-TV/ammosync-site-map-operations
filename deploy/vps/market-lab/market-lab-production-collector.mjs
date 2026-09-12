#!/usr/bin/env node
// Startup gate only: the existing real engine owns all collection and leases.
import {pathToFileURL} from 'node:url';
import {publishCollectorProcess, verifyActivation} from './market-lab-service-gate.mjs';

process.umask(0o077);
try {
  const context = await verifyActivation();
  const cleanup = publishCollectorProcess(context);
  process.once('exit', cleanup);
  process.argv = [process.execPath, context.cliPath, 'serve', '--data-dir', context.activation.dataDirectory];
  await import(pathToFileURL(context.cliPath));
} catch (error) {
  const code = /^MARKET_LAB_[A-Z_]+$/.test(error?.code ?? '') ? error.code : 'MARKET_LAB_COLLECTOR_START_REFUSED';
  console.error(JSON.stringify({error: code}));
  process.exitCode = 1;
}
