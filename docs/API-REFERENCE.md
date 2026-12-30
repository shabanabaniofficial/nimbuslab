# NimbusLab — API Reference

Base URL (production): `https://nimbuslab-theta.vercel.app`

Protected endpoints require the session cookie created by `POST /api/auth/login`. Unless specified otherwise, errors are returned as JSON.

## Authentication

### POST /api/auth/login

Signs in an existing seeded or registered account and sets the session cookie.

```json
{
  "email": "cse-lab1@abes.edu",
  "password": "Tenant@123"
}
```

### POST /api/auth/register

Creates a tenant account. Required fields: `name`, `email`, `password` (minimum 6 characters).

### GET /api/auth/me

Returns the current session user.

### POST /api/auth/logout

Clears the session cookie.

## Health and configuration

### GET /health

Public. Returns hackathon identity, deployed commit, database status and storage mode.

### GET /api/config

Returns system parameters, OS image catalogue, active placement policy and storage mode.

### PATCH /api/config

Admin only. Switches placement policy.

```json
{ "placement_policy": "First-Fit" }
```

Allowed values: `Best-Fit`, `First-Fit`.

## Hosts

### GET /api/hosts

Returns host capacity and utilisation. Admin sees cluster-wide details; tenant response is scoped to that tenant's VM usage.

### GET /api/hosts/heatmap

Returns recorded host utilisation history.

### POST /api/hosts/consolidate

Admin only. Plans and applies eligible VM consolidation, powers off evacuated hosts, and writes migration/power events.

## Virtual machines

### GET /api/vms

Returns VMs visible to the current user. Tenants receive only their own VMs.

### POST /api/vms

Creates and starts a VM. The request includes a name, vCPU count, RAM size and OS image identifier. Admin may optionally specify a tenant; a tenant creates within their own tenant scope.

Example:

```json
{
  "name": "python-lab-01",
  "vcpu": 2,
  "ram_gb": 4,
  "os_image": "ubuntu-python-ml"
}
```

A successful creation returns HTTP 201. Invalid input returns a validation error. If no host can fit the request, the API returns HTTP 409 with the placement rejection reason.

### PATCH /api/vms/{id}

Owner or admin. The action field supports:

- `stop`: stops a Running VM, frees vCPU/RAM and keeps its host assignment.
- `start`: starts a Stopped VM; if its host is full, attempts automatic migration to a host that fits.
- `terminate`: terminates the VM and preserves billing/audit history.
- `migrate`: admin-only live migration; include the target host field expected by the UI/API.
- `set_cpu_load`: updates simulated CPU load for a Running VM.

Example stop request:

```json
{ "action": "stop" }
```

## Tenants, bills and events

### GET /api/tenants

Admin receives all tenants; a tenant receives only its own tenant record. Password hashes are not included in the response.

### GET /api/tenants/{id}/bill

Admin or the matching tenant only. Computes charges from Running intervals in the event log:

`hours × (vCPU × ₹3 + RAM_GB × ₹0.50)`

### GET /api/events

Admin receives cluster events; tenants receive events scoped to their tenant.

## Auto-scaling

### GET /api/autoscale

Returns auto-scaling groups visible to the current user and their running member metrics.

### POST /api/autoscale

Creates an auto-scaling group from a template. Required fields include `name`, `template_prefix`, `vcpu`, `ram_gb`, `os_image`, `cpu_threshold`, `min_instances` and `max_instances`.

### POST /api/autoscale/evaluate

Evaluates enabled groups visible to the user. If average CPU meets/exceeds the threshold and the group is below its maximum, the service attempts to place and start a new VM.

Optional request:

```json
{ "group_id": "asg-id" }
```

## AI recommendation

### POST /api/ai/recommend

Accepts a plain-English VM request and returns a recommended VM size and OS image. The external AI token is optional; the project includes a fallback recommendation path.

```json
{
  "prompt": "A Linux machine for a Python lab"
}
```

## Important response codes

| HTTP status | Meaning |
|---:|---|
| 200 | Request succeeded |
| 201 | Resource created |
| 400 | Invalid request data or unsupported action |
| 401 | Login required or invalid credentials |
| 403 | Authenticated user does not have permission |
| 404 | Resource not found |
| 409 | VM placement/restart conflict or duplicate registration |
| 503 | Production database is not configured/available |

For exact request validation and response fields, the route handler source under `src/app/api/` is authoritative.
