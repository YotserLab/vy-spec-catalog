# Spec (generated; do not edit)

**Ansible is an agentless automation engine that runs YAML playbooks of tasks against inventory hosts via connection plugins, variables and packaged roles and collections.**  (size L)

**Users:** operator: Person or CI job running ansible-playbook, ansible, ansible-galaxy and ansible-vault; author: Writer of playbooks, roles, inventory and collection/role packages; consumer: Team installing and using published collections and roles

**Scope:** playbook structure: plays, hosts patterns, pre_tasks, tasks, post_tasks, handlers, roles section; play keywords: serial, strategy, forks, max_fail_percentage, any_errors_fatal, gather_facts, order, vars, vars_files, vars_prompt; task lifecycle statuses ok, changed, failed, skipped, unreachable and unreachable handling; handlers notified on change, blocks/rescue/always, tags, check mode, loops, retries, register, delegation, become; variable precedence, magic variables, facts, group_vars/host_vars, include_vars, set_facts, extra vars, vault; inventory plugins and sources: ini, yaml, scripts, dynamic inventory, patterns and children; role layout, dependencies, include_role vs import_role, role vars/defaults/meta precedence; module types and idempotency, action plugins, connection plugins, become plugins; ansible-galaxy requirements.yml, galaxy.yml, collection build/publish/install/verify, role install; Jinja2 templating: expressions, filters, lookups, template module, unsafe

**Out of scope:** individual module implementations (hundreds of modules; only the contract is specified); network device CLI plugins (cliconf, netconf, httpapi) beyond their existence as plugin types; controller-side collection content details for specific collections; AWX/Tower and automation controller UI and job scheduling; ansible-navigator, ansible-builder and molecule test tooling internals; Windows PowerShell module runtime details

## playbook (PLY) - Playbook structure and play-level execution control.
- **Playbook**: name, plays
- **Play**: name, hosts, gather_facts, serial, strategy, forks, vars, roles, sections
- **PlaySection**: pre_tasks, tasks, post_tasks, handlers
- States Play: pending -> running -> ok | failed | unreachable
- `PLY-R01` A playbook is an ordered list of plays executed sequentially against their hosts patterns.
- `PLY-R02` Every play requires a hosts pattern; a pattern matching no hosts leaves the play with an empty host list and no tasks execute.
- `PLY-R03` Sections run in order pre_tasks, roles/tasks, post_tasks, then handlers at play end.
- `PLY-R04` serial splits a play's hosts into batches run one at a time; a scalar or list of batch sizes is allowed.
- `PLY-R05` When every host in a serial batch fails or is unreachable, the remaining batches are skipped.
- `PLY-R06` strategy linear (default) runs each task across all hosts before the next; free lets hosts run independently.
- `PLY-R07` forks bounds parallel host execution (default 5); max_fail_percentage aborts the play when failures exceed the threshold.
- `PLY-R08` any_errors_fatal = true stops the play for all hosts on the first task failure.
- `PLY-R09` gather_facts = false skips implicit fact gathering; facts can be gathered later with the setup module.
- `PLY-R10` vars, vars_files and vars_prompt define play-scoped variables; vars_prompt values are hidden input.
- `PLY-R11` order controls host ordering within a play (inventory, sorted, reverse_sorted, shuffle).
- `PLY-R12` --limit restricts execution to a subset of hosts matching the pattern; unmatched plays are skipped.
- `PLY-R13` force_handlers = true runs notified handlers even when a play fails mid-way.
- `PLY-R14` --limit that excludes all hosts of a play skips that play entirely without error.

**Stories:**
- `PLY-UC01` [P1] operator rolls out a playbook safely in batches (PLY-R01, PLY-R04, PLY-R05)
  - Given play with serial: [2, 10], when ansible-playbook runs, then hosts execute in batches of 2 then 10
  - Given a batch where all hosts fail, when the batch ends, then remaining batches are skipped
- `PLY-UC02` [P1] author targets only web servers (PLY-R02, PLY-R12)
  - Given hosts: webservers, when ansible-playbook --limit web1 runs, then only web1 executes
  - Given hosts: dbservers but no db hosts in inventory, when the play runs, then no task executes for that play
- `PLY-UC03` [P2] author runs handlers despite a mid-play failure (PLY-R13)
  - Given force_handlers: true and a notified handler, when a task fails, then handlers still run

## tasks (TSK) - Task execution lifecycle, handlers, blocks, loops, retries and task keywords.
- **Task**: action, args, when, notify, register, loop, retries
- **TaskResult**: status, changed, failed, unreachable, msg
- **Handler**: listen, notify topics
- **Block**: block, rescue, always
- States TaskResult: pending -> ok | changed | failed | skipped | unreachable
- `TSK-R01` A task reports exactly one status per host: ok, changed, failed, skipped or unreachable.
- `TSK-R02` Handlers are notified only when a notifying task reports changed; each handler runs once per host per play.
- `TSK-R03` meta: flush_handlers forces pending notified handlers to run immediately.
- `TSK-R04` A failed task without ignore_errors marks the host failed and skips its remaining tasks in the play.
- `TSK-R05` ignore_errors = true lets a host continue after a failed task while recording the failure.
- `TSK-R06` block/rescue/always run rescue tasks when any block task fails and always tasks regardless of outcome.
- `TSK-R07` loop or with_* iterates a task; loop_control controls index_var, label and loop_var naming.
- `TSK-R08` until + retries + delay re-runs a task until the condition holds or retries are exhausted.
- `TSK-R09` register stores the task result in a variable for later tasks on the same host.
- `TSK-R10` failed_when and changed_when override the result status based on expressions over the result.
- `TSK-R11` --check mode makes modules report what would change; tasks can opt out with check_mode: no.
- `TSK-R12` no_log = true hides task arguments and result details from output; it is the mechanism for secret values.
- `TSK-R13` delegate_to runs the task on a different host; run_once executes a task only on the first host.
- `TSK-R14` become escalates privileges on the remote host via become_method (sudo default) and become_user.
- `TSK-R15` async + poll runs a task in the background and polls for completion up to the async timeout.

**Stories:**
- `TSK-UC01` [P1] author restarts a service only when config changed (TSK-R02, TSK-R03)
  - Given a task with notify: restart nginx that reports changed, when the play ends, then the handler runs once
  - Given a task reporting ok, when the play ends, then the notified handler does not run
- `TSK-UC02` [P1] author retries until a service is healthy (TSK-R08, TSK-R09)
  - Given until: result.stdout == 'ok' and retries: 5, when the service starts late, then the task succeeds on a later attempt
  - Given retries exhausted, when all attempts fail, then the host is marked failed
- `TSK-UC03` [P2] operator previews changes safely (TSK-R11, TSK-R12)
  - Given --check, when a copy task runs, then the module reports changed without modifying the file
  - Given a task with no_log: true, when output is rendered, then args and result details are hidden

## variables (VAR) - Variable resolution, precedence, facts, magic variables and secret vaulting.
- **Variable**: name, value, origin, scope
- **Fact**: name, value, source
- **MagicVariable**: inventory_hostname, groups, hostvars, group_names
- **VaultSecret**: ciphertext, vault_id
- `VAR-R01` Variable precedence runs from role defaults (lowest) through inventory and play sources to extra vars (-e, highest).
- `VAR-R02` Role defaults are the lowest-precedence source; they are overridden by every other definition.
- `VAR-R03` set_fact and registered task results outrank play vars and vars_files for subsequent tasks.
- `VAR-R04` Facts gathered by setup populate ansible_facts.* and are host-scoped.
- `VAR-R05` Magic variables (inventory_hostname, groups, hostvars, group_names) are always available without declaration.
- `VAR-R06` group_vars and host_vars directories adjacent to inventory or playbook inject scoped variables.
- `VAR-R07` include_vars loads variables at runtime per host or play; vars_files loads at play parse time.
- `VAR-R08` ansible-vault encrypts files or inline !vault values; decryption needs the vault password or password file.
- `VAR-R09` Variables are templated lazily: a value is rendered when first referenced, not when defined.
- `VAR-R10` hostvars and groups let a play reference variables of other hosts without delegating.
- `VAR-R11` vars_prompt asks the operator interactively and stores the answer as a play variable.
- `VAR-R12` Undefined variable references fail templating with a clear error rather than silently passing.

**Stories:**
- `VAR-UC01` [P1] author overrides a default per environment (VAR-R01, VAR-R02, VAR-R06)
  - Given role default port=80 and group_vars/prod.yml port=443, when a prod host runs, then port resolves to 443
  - Given -e port=8080, when the play runs, then port is 8080 regardless of files
- `VAR-UC02` [P1] operator stores secrets safely (VAR-R08, VAR-R12)
  - Given a vaulted variable file, when the playbook runs with the vault password, then secrets decrypt at runtime
  - Given a missing vault password, when decryption is attempted, then the run fails with a vault error
- `VAR-UC03` [P2] author uses facts in conditionals (VAR-R04, VAR-R05)
  - Given gather_facts enabled, when a task uses ansible_facts.os_family, then the detected family is available
  - Given inventory_hostname referenced in a template, when rendered, then the current host name is substituted

## inventory (INV) - Inventory sources, host and group structure, patterns and dynamic inventory.
- **InventoryHost**: name, vars, groups
- **InventoryGroup**: name, hosts, children, vars
- **InventorySource**: path_or_plugin, format
- `INV-R01` Inventory sources are passed with -i and merged; ini, yaml, script and plugin formats are supported.
- `INV-R02` Ungrouped hosts belong to the implicit all and ungrouped groups; all contains every host.
- `INV-R03` Group hierarchy is expressed with :children in ini or children in yaml; membership is inherited downward.
- `INV-R04` Host and group vars can be set inline, in host_vars/ and group_vars/ files, or by inventory plugins.
- `INV-R05` Patterns select hosts: names, groups, wildcards, :! exclusions and & intersections compose with order_patterns.
- `INV-R06` Dynamic inventory scripts/plugins emit JSON with _meta.hostvars and _meta.hostvars groups.
- `INV-R07` ansible-inventory --list and --graph dump the resolved inventory for inspection.
- `INV-R08` localhost is implicitly available when no inventory is provided, with ansible_connection=local implied for it.
- `INV-R09` Inventory plugins are configured via YAML files in inventory_plugins dirs or enabled by name.
- `INV-R10` Multiple -i sources merge; later sources can add hosts and vars but host identity is by name.

**Stories:**
- `INV-UC01` [P1] author defines grouped infrastructure inventory (INV-R02, INV-R03, INV-R04)
  - Given [web] hosts web1 web2 and [web:children] lb, when a play targets web, then web1, web2 and lb members run
  - Given group_vars/web.yml with http_port, when web1 runs, then the var is in scope
- `INV-UC02` [P1] operator pulls cloud inventory dynamically (INV-R01, INV-R06)
  - Given an inventory plugin emitting JSON, when ansible-inventory --list runs, then hosts and _meta vars appear
  - Given two -i sources, when inventory loads, then hosts from both are merged
- `INV-UC03` [P2] author composes host selection patterns (INV-R05)
  - Given pattern 'webservers:!bastion', when a play runs, then bastion is excluded from webservers
  - Given pattern 'webservers:&prod', when evaluated, then only prod webservers match

## roles (ROL) - Role packaging, structure, dependencies and include/import semantics.
- **Role**: tasks, handlers, vars, defaults, meta, templates, files
- **RoleDependency**: role, version, apply
- **RoleInvocation**: name, tasks_from, vars, apply
- `ROL-R01` A role is a directory with tasks/main.yml plus optional handlers, vars, defaults, meta, templates and files.
- `ROL-R02` tasks/main.yml is the entry point; tasks_from selects an alternate task file inside the role.
- `ROL-R03` Role defaults have the lowest precedence of all variable sources; role vars override inventory and play vars but not extra vars.
- `ROL-R04` meta/main.yml dependencies run before the role's own tasks, in declared order.
- `ROL-R05` import_role is static: resolved and parsed at playbook load time, inheriting play keywords.
- `ROL-R06` include_role is dynamic: resolved at runtime per host and can be conditional or looped.
- `ROL-R07` include_tasks is dynamic while import_tasks is static; both include arbitrary task files.
- `ROL-R08` A role referenced by FQCN (namespace.collection.role) resolves inside an installed collection.
- `ROL-R09` Role parameters passed at invocation act like extra vars for that role's scope.
- `ROL-R10` allow_duplicates in meta permits the same role to run multiple times in one play.
- `ROL-R11` Roles listed in a play's roles section run in order after pre_tasks and before post_tasks.

**Stories:**
- `ROL-UC01` [P1] author packages a reusable web-server role (ROL-R01, ROL-R02, ROL-R03)
  - Given roles/web/tasks/main.yml and defaults/main.yml, when a play uses role web, then defaults apply unless overridden
  - Given tasks_from: configure, when the role is invoked, then tasks/configure.yml runs instead of main.yml
- `ROL-UC02` [P1] author chooses static vs dynamic inclusion (ROL-R05, ROL-R06, ROL-R07)
  - Given import_role with a static name, when the playbook loads, then the role tasks are inlined and parse-time validated
  - Given include_role inside a loop, when each iteration runs, then the role executes once per item per host
- `ROL-UC03` [P2] author declares role dependencies (ROL-R04)
  - Given meta dependencies on common and ntp, when role web runs, then common and ntp tasks execute first

## modules (MOD) - Module and plugin architecture: execution contract, idempotency and plugin types.
- **Module**: action, argspec, supports_check_mode, supports_async
- **ModuleResult**: changed, failed, msg, stdout, stderr
- **ActionPlugin**: wraps module, transports args
- **ConnectionPlugin**: ssh, paramiko, local, psrp, winrm
- **PluginType**: filter, lookup, test, callback, become, vars
- `MOD-R01` Modules are the unit of remote work; each task resolves to one module action with arguments.
- `MOD-R02` A module reports changed=true only when it actually modified state; unchanged runs report changed=false (idempotency).
- `MOD-R03` Module arguments are validated against the module argspec; invalid args fail before execution.
- `MOD-R04` Action plugins wrap module execution, handling transfers, templating and result shaping.
- `MOD-R05` Connection plugins abstract transport; ssh is the default for POSIX, psrp/winrm for Windows, local for controller.
- `MOD-R06` become plugins escalate privileges remotely (sudo, su, doas, runas) independent of connection.
- `MOD-R07` filter, lookup, test, callback, vars and inventory plugins extend templating, discovery and output.
- `MOD-R08` command and script modules bypass idempotency and always report changed unless overridden.
- `MOD-R09` raw executes a command without module packaging; it is the escape hatch and reports changed by default.
- `MOD-R10` Modules run with a restricted environment; environment keyword injects variables for the remote process.
- `MOD-R11` Modules that support async can run detached; async_val + poll controls background execution.
- `MOD-R12` FQCN module names (namespace.collection.module) resolve inside collections before builtin lookup.

**Stories:**
- `MOD-UC01` [P1] author writes an idempotent configuration task (MOD-R01, MOD-R02, MOD-R03)
  - Given apt: name=nginx state=present run twice, when the second run executes, then changed=false
  - Given an invalid module argument, when the task runs, then it fails before touching the host
- `MOD-UC02` [P1] operator manages Windows hosts (MOD-R05, MOD-R06)
  - Given ansible_connection=winrm, when a task runs, then commands execute over WinRM instead of SSH
  - Given become_method=runas, when become is set, then tasks elevate via Windows runas
- `MOD-UC03` [P2] author uses collection modules by FQCN (MOD-R12)
  - Given community.general.ufw, when the task names it, then the collection module resolves and runs

## galaxy (GAL) - Ansible Galaxy packaging and distribution for collections and roles.
- **GalaxyRequirement**: collections, roles, versions, sources
- **CollectionManifest**: namespace, name, version, description, authors, license_file, build_ignore
- **CollectionArtifact**: tarball, signatures
- **InstalledCollection**: namespace, name, version, path
- States CollectionArtifact: built -> signed -> published -> installed
- `GAL-R01` requirements.yml declares collections and roles with versions and install sources for ansible-galaxy install -r.
- `GAL-R02` galaxy.yml is the collection manifest: namespace, name, version, description, authors, license_file and build_ignore are required fields.
- `GAL-R03` ansible-galaxy collection build produces a versioned tarball artifact from a galaxy.yml directory.
- `GAL-R04` Collections publish to galaxy.ansible.com or a private automation hub via ansible-galaxy collection publish.
- `GAL-R05` ansible-galaxy collection install fetches artifacts into configured collection paths and verifies checksums.
- `GAL-R06` Signed collections carry detached GPG signatures verified on install when signature checking is enabled.
- `GAL-R07` ansible-galaxy role install fetches roles from Galaxy or git/URL sources into roles_path.
- `GAL-R08` Version constraints in requirements.yml accept exact versions, ranges and pre-release selectors.
- `GAL-R09` Collection and role names are namespaced; FQCN resolution requires the collection installed.
- `GAL-R10` build_ignore in galaxy.yml excludes files from the built artifact.

**Stories:**
- `GAL-UC01` [P1] author publishes a collection (GAL-R02, GAL-R03, GAL-R04)
  - Given galaxy.yml with namespace acme and name tools version 1.2.0, when ansible-galaxy collection build runs, then acme-tools-1.2.0.tar.gz is produced
  - Given the tarball and credentials, when ansible-galaxy collection publish runs, then the collection is uploaded
- `GAL-UC02` [P1] operator installs pinned dependencies (GAL-R01, GAL-R05, GAL-R08)
  - Given requirements.yml pinning community.general:>=6.0.0, when ansible-galaxy collection install -r runs, then a matching version installs
  - Given a role source git+https, when ansible-galaxy role install runs, then the role lands in roles_path
- `GAL-UC03` [P2] operator verifies signed artifacts (GAL-R06)
  - Given a signed collection tarball and the publisher key, when signature verification runs, then authenticity is confirmed or the install fails

## templating (TMP) - Jinja2 expression evaluation, filters, lookups and template rendering across the engine.
- **TemplateExpression**: source, context, result
- **LookupPlugin**: name, terms, variables
- **FilterPlugin**: name, input, args
- **RenderedTemplate**: source_file, destination
- `TMP-R01` {{ }} expressions are evaluated lazily wherever strings appear: task args, vars, conditionals, handlers.
- `TMP-R02` Filters transform values (default, mandatory, combine, to_json, from_json, quote, basename, regex_replace...).
- `TMP-R03` Lookups (file, env, pipe, password, template, vars, first_found...) fetch data at evaluation time.
- `TMP-R04` The template module renders a Jinja2 file to a destination on the remote host.
- `TMP-R05` |unsafe marks a value to skip recursive templating, preventing double evaluation.
- `TMP-R06` when: conditionals evaluate Jinja2 expressions; a bare variable name must not be used as the whole expression.
- `TMP-R07` hostvars, group_names, groups and inventory_hostname are valid template context roots.
- `TMP-R08` Custom filters, tests, lookups and callbacks load from plugin paths and installed collections.
- `TMP-R09` Template errors fail the task with the expression location reported.
- `TMP-R10` ANSIBLE_JINJA2_NATIVE and related settings control whether results stay native types or become strings.

**Stories:**
- `TMP-UC01` [P1] author renders config files per host (TMP-R01, TMP-R04, TMP-R07)
  - Given template: src=nginx.conf.j2 dest=/etc/nginx/nginx.conf, when the task runs, then the file renders with host vars
  - Given {{ inventory_hostname }} in the template, when rendered on web1, then web1 appears in the output
- `TMP-UC02` [P1] author guards optional values (TMP-R02, TMP-R06)
  - Given {{ my_var | default('x') }}, when my_var is undefined, then 'x' is used without error
  - Given when: my_var, when my_var is a string 'false', then the condition errors demanding a real boolean expression
- `TMP-UC03` [P2] author prevents double templating (TMP-R05)
  - Given a value marked |unsafe containing {{ }}, when re-templated, then it is not re-evaluated

## Non-functional
- `NF01` Task results are deterministic: a module reports changed=false when the desired state already holds.
- `NF02` Secrets can be vaulted at rest (ansible-vault) and masked in output via no_log.
- `NF03` Execution is agentless; the controller pushes modules over the connection plugin (default SSH).
- `NF04` Parallelism is bounded by forks (default 5) and serial batches limit blast radius.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream ansible/ansible at commit 439ded179564fd24b76b811545d57002da06a64e on branch devel (GPL-3.0-only, ansible-core).
- `A02` Coverage is partial: the engine, executor, vars, inventory, plugins, playbook and galaxy layers are specified; community collection contents are not.
- `A03` ansible-test, ansible-builder, ansible-navigator and AWX are treated as out of scope.

## Constraints
- **team**: ansible/ansible upstream community (Red Hat / Ansible team)
- **deadline**: na: continuously developed upstream project on the devel branch
- **budget_monthly**: na: open-source project without a hosting or infrastructure budget
- **infra_allowed**: ['cli', 'ssh_connection', 'winrm_psrp', 'local_execution', 'vault_file_encryption', 'galaxy_package_registry']
- **infra_forbidden**: ['server_database', 'rest_api_server', 'message_queue', 'multi_tenant_ui']

## Technical plan
- **language**: Python 3 (ansible-core CLI)
- **execution**: agentless push over connection plugins (ssh, paramiko, local, psrp, winrm)
- **playbooks**: YAML plays, tasks, handlers, roles, blocks/rescue/always
- **templating**: Jinja2 expressions, filters, lookups, template module
- **variables**: precedence-ordered vars, facts, group_vars/host_vars, magic variables
- **secrets**: ansible-vault file encryption plus no_log masking
- **inventory**: plugin-based (ini, yaml, scripts, dynamic inventory) with group patterns
- **packaging**: ansible-galaxy collections/roles as signed tarballs with requirements.yml
- **plugins**: action, callback, filter, lookup, test, become, vars, connection plugins
- `D01` Agentless execution: the controller pushes modules over connection plugins instead of running a target daemon (NF03, constraints.infra_allowed).
  - because: No agent install or upgrade on managed hosts; credentials and modules travel per task.
  - rejected: Agent-based model like Puppet/Ruby or Salt minions.
  - accepted_loss: Each connection must be re-established; no persistent host-side state.
  - revisit_when: Managed hosts without SSH/WinRM reachability become a target segment.
- `D02` Idempotent modules that report changed=false when desired state holds (NF01).
  - because: Playbook reruns must converge safely and support check mode and retries.
  - rejected: Imperative scripts with no declared desired state.
  - accepted_loss: Module authors must model desired state; complex modules are harder to write.
  - revisit_when: A use case cannot be expressed idempotently even with command/shell fallback.
- `D03` Variable resolution via documented precedence plus ansible-vault for at-rest secrets (NF02).
  - because: Deterministic, inspectable resolution beats implicit context; vault keeps secrets out of playbooks.
  - rejected: A central secrets manager or runtime config service (constraints.infra_forbidden).
  - accepted_loss: Vault passphrases must be distributed out of band; no per-secret ACLs.
  - revisit_when: Enterprise secret-manager integration demand (controller side, e.g. AWX).
- `D04` Package distribution through ansible-galaxy tarballs and requirements.yml instead of a hosted service.
  - because: Galaxy is the canonical registry; tarballs are verifiable offline artifacts.
  - rejected: A proprietary package manager or private-only registry.
  - accepted_loss: No dependency resolver; versions pinned explicitly in requirements.yml.
  - revisit_when: Dependency resolution becomes a recurring user pain point.

## Data model
- **Playbook**: name, plays
  - plays -> Play (one-to-many)
- **Play**: name, hosts, gather_facts, serial, strategy, forks, vars, roles, sections
  - sections -> PlaySection (one-to-one)
  - roles -> RoleInvocation (one-to-many)
  - vars -> Variable (one-to-many)
- **PlaySection**: pre_tasks, tasks, post_tasks, handlers
  - tasks -> Task (one-to-many)
  - handlers -> Handler (one-to-many)
- **Task**: action, args, when, notify, register, loop, retries
  - register -> TaskResult (one-to-one)
  - notify -> Handler (many-to-many)
  - action -> Module (many-to-one)
- **TaskResult**: status, changed, failed, unreachable, msg
- **Handler**: listen, notify topics
  - notify -> Task (many-to-many)
- **Block**: block, rescue, always
  - block -> Task (one-to-many)
- **Variable**: name, value, origin, scope
- **Fact**: name, value, source
  - source -> InventoryHost (many-to-one)
- **MagicVariable**: inventory_hostname, groups, hostvars, group_names
  - inventory_hostname -> InventoryHost (one-to-one)
  - groups -> InventoryGroup (many-to-many)
- **VaultSecret**: ciphertext, vault_id
- **InventoryHost**: name, vars, groups
  - groups -> InventoryGroup (many-to-many)
  - vars -> Variable (one-to-many)
- **InventoryGroup**: name, hosts, children, vars
  - hosts -> InventoryHost (one-to-many)
  - children -> InventoryGroup (many-to-many)
  - vars -> Variable (one-to-many)
- **InventorySource**: path_or_plugin, format
  - format -> InventoryGroup (one-to-many)
- **Role**: tasks, handlers, vars, defaults, meta, templates, files
  - tasks -> Task (one-to-many)
  - handlers -> Handler (one-to-many)
  - vars -> Variable (one-to-many)
  - meta -> RoleDependency (one-to-many)
- **RoleDependency**: role, version, apply
  - role -> Role (many-to-one)
- **RoleInvocation**: name, tasks_from, vars, apply
  - name -> Role (many-to-one)
  - vars -> Variable (one-to-many)
- **Module**: action, argspec, supports_check_mode, supports_async
  - action -> ModuleResult (one-to-one)
  - action -> ActionPlugin (one-to-one)
- **ModuleResult**: changed, failed, msg, stdout, stderr
- **ActionPlugin**: wraps module, transports args
  - wraps module -> Module (many-to-one)
- **ConnectionPlugin**: ssh, paramiko, local, psrp, winrm
  - ssh -> Module (one-to-many)
- **PluginType**: filter, lookup, test, callback, become, vars
  - filter -> FilterPlugin (one-to-many)
  - lookup -> LookupPlugin (one-to-many)
- **GalaxyRequirement**: collections, roles, versions, sources
  - collections -> InstalledCollection (many-to-many)
- **CollectionManifest**: namespace, name, version, description, authors, license_file, build_ignore
  - version -> CollectionArtifact (one-to-one)
- **CollectionArtifact**: tarball, signatures
  - tarball -> InstalledCollection (one-to-many)
- **InstalledCollection**: namespace, name, version, path
- **TemplateExpression**: source, context, result
  - source -> RenderedTemplate (many-to-one)
- **LookupPlugin**: name, terms, variables
  - variables -> Variable (many-to-many)
- **FilterPlugin**: name, input, args
  - input -> TemplateExpression (one-to-many)
- **RenderedTemplate**: source_file, destination
  - source -> TemplateExpression (one-to-many)

## Contracts
- Contract `playbook_run` [job] playbook -> tasks -> inventory -> variables -> roles -> modules (PLY-R01, TSK-R01, TSK-R03, TSK-R05, TSK-R07, MOD-R01, INV-R01)
  - idempotency: Task results are deterministic; a module reports changed=false when desired state holds (TSK-R05, MOD-R01).
  - on_failure: Failed or unreachable hosts are recorded in TaskResult; play continues per any_errors_fatal/serial policy (TSK-R03, TSK-R07).
- Contract `connection_transport` [http] inventory -> modules -> playbook (INV-R06, MOD-R05, MOD-R07, PLY-R09)
  - idempotency: Each module call is a fresh connection; retries re-establish the connection (MOD-R05, INV-R06).
- Contract `variable_resolution` [job] variables -> playbook -> tasks -> templating (VAR-R01, VAR-R04, VAR-R08, TMP-R01, TMP-R02)
  - idempotency: Resolution is deterministic: same inputs produce the same value per precedence rules (VAR-R01, VAR-R04).
  - on_failure: Undefined variables fail templating unless default() or the undefined filter is used (TMP-R02, VAR-R08).
- Contract `galaxy_install` [http] galaxy -> roles -> modules (GAL-R01, GAL-R05, GAL-R07, GAL-R08)
  - idempotency: Install of an already-present collection version is a no-op; signatures are verified (GAL-R05, GAL-R08).
- Contract `handler_notification` [event] tasks -> playbook (TSK-R09, TSK-R10, PLY-R05)
  - idempotency: Handlers run once per play at the end even when notified multiple times (TSK-R09).
  - on_failure: A failed handler marks the task run failed but already-executed tasks keep their results (TSK-R10).
- Contract `templating_render` [job] templating -> modules -> playbook (TMP-R01, TMP-R04, TMP-R07)
  - idempotency: Rendering the same source with the same context yields the same output (TMP-R01).
  - on_failure: Syntax errors abort the task with the template line reported; unsafe values are not re-evaluated (TMP-R04, TMP-R07).

---
Gate status: OK
