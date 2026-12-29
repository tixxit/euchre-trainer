// CloudFront Function (cloudfront-js-2.0), runs on every viewer request.
//
// Sends every other hostname to the primary one with a 301, keeping the path
// and query string. The stack fills in the hostname when it deploys.

var PRIMARY_HOST = "__PRIMARY_HOST__";

function handler(event) {
  var request = event.request;
  var host = request.headers.host ? request.headers.host.value.toLowerCase() : PRIMARY_HOST;
  if (host === PRIMARY_HOST) return request;

  var query = queryString(request.querystring);
  return {
    statusCode: 301,
    statusDescription: "Moved Permanently",
    headers: {
      location: { value: "https://" + PRIMARY_HOST + request.uri + (query ? "?" + query : "") },
      "cache-control": { value: "public, max-age=86400" },
    },
  };
}

// Rebuilds the query string as received. CloudFront passes values through
// still percent-encoded, so they are not re-encoded here.
function queryString(querystring) {
  var parts = [];
  for (var name in querystring) {
    var param = querystring[name];
    var values = param.multiValue || [param];
    for (var i = 0; i < values.length; i++) {
      parts.push(values[i].value === "" ? name : name + "=" + values[i].value);
    }
  }
  return parts.join("&");
}
