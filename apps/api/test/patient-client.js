// A patient app talking to the API with a bearer token.
function patientClient(server) {
  return async (path, body, token) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/patient${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body)
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
}

module.exports = { patientClient };
