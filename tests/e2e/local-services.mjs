import { readFile, readdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import EmbeddedPostgres from "embedded-postgres";
import solc from "solc";
import { Client } from "pg";

export const token = "0xaf88d065e77c8cC2239327C5EDb3A432268e5831";
export const rollup = "0x0000000000000000000000000000000000100001";

export async function localDatabase(directory, port, root, password) {
  const database = new EmbeddedPostgres({ databaseDir: directory, port, user: "qa", password,
    persistent: true, onLog() {}, postgresFlags: ["-c", "listen_addresses=127.0.0.1"] });
  await database.initialise();
  await database.start();
  const connectionString = `postgresql://qa:${password}@127.0.0.1:${port}/postgres`;
  const client = new Client({ connectionString });
  try {
    await client.connect();
    for (const name of (await readdir(root + "/migrations")).filter(name => name.endsWith(".sql")).sort()) {
      if (name.startsWith("007_")) {
        execFileSync(process.execPath, ["--experimental-strip-types", root + "/scripts/migrate-partner-ids.mjs"], {
          cwd: root, env: { PORTAL_DATABASE_URL: connectionString }, stdio: ["ignore", "pipe", "pipe"],
        });
        continue;
      }
      if (name.startsWith("008_")) continue; // Applied by migrate-partner-ids.mjs.
      await client.query(await readFile(root + "/migrations/" + name, "utf8"));
    }
    // The ephemeral database accepts only the exact amount used by the local chain.
    await client.query("ALTER TABLE spot_deposits DROP CONSTRAINT portal_partner_payments_amount_raw_check, ADD CHECK (amount_raw = 0)");
  } catch (error) {
    await client.end();
    await database.stop();
    throw error;
  }
  await client.end();
  let stopping;
  return { connectionString, stop: () => stopping ??= database.stop() };
}

export async function installContracts(rpcUrl) {
  const content = `contract TestUSDC {
    event Transfer(address indexed from, address indexed to, uint256 value);
    function symbol() external pure returns (string memory) { return "USDC"; }
    function decimals() external pure returns (uint8) { return 6; }
    function balanceOf(address) external pure returns (uint256) { return 0; }
    function allowance(address, address) external pure returns (uint256) { return 0; }
    function transfer(address to, uint256 amount) external returns (bool) {
      require(amount == 0); emit Transfer(msg.sender, to, amount); return true;
    }
  }
  contract TestMulticall {
    struct Call { address target; bool allowFailure; bytes data; }
    struct Result { bool success; bytes returnData; }
    function aggregate3(Call[] calldata calls) external payable returns (Result[] memory result) {
      result = new Result[](calls.length);
      for (uint256 i; i < calls.length; i++) {
        (bool ok, bytes memory data) = calls[i].target.call(calls[i].data);
        require(ok || calls[i].allowFailure); result[i] = Result(ok, data);
      }
    }
  }
  contract TestRollup {
    event Deposited(bytes32 account, uint256 amount);
    function depositForAccount(bytes32 account, uint256 amount) external {
      require(amount == 0 && account == bytes32(uint256(uint160(msg.sender))));
      emit Deposited(account, amount);
    }
  }`;
  const input = { language: "Solidity", sources: { "Test.sol": { content } },
    settings: { evmVersion: "paris", outputSelection: { "*": { "*": ["evm.deployedBytecode.object"] } } } };
  const output = JSON.parse(solc.compile(JSON.stringify(input)));
  if (!output.contracts) throw new Error(JSON.stringify(output.errors));
  for (const [name, address] of [["TestUSDC", token], ["TestRollup", rollup], ["TestMulticall", "0xcA11bde05977b3631167028862bE2a173976CA11"]]) {
    const code = output.contracts["Test.sol"][name].evm.deployedBytecode.object;
    const res = await fetch(rpcUrl, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "anvil_setCode", params: [address, "0x" + code] }) });
    const result = await res.json();
    if (!res.ok || result.error) throw new Error("Failed to install local contract " + name + ": " + JSON.stringify(result.error));
  }
}
