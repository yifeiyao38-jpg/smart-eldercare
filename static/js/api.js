/* api.js —— 统一的后端请求封装 */
var Api = (function(){
  function request(method, url, body){
    var opts = {
      method: method,
      headers: {"Content-Type": "application/json"},
      credentials: "same-origin"
    };
    if (body !== undefined) opts.body = JSON.stringify(body);
    return fetch(url, opts).then(function(r){
      if (r.status === 401) {
        window.location.href = "/";
        return Promise.reject(new Error("未登录"));
      }
      return r.json().then(function(data){
        if (!r.ok) {
          var err = new Error(data.error || ("请求失败 (" + r.status + ")"));
          err.data = data;
          throw err;
        }
        return data;
      });
    });
  }
  return {
    get: function(url){ return request("GET", url); },
    post: function(url, body){ return request("POST", url, body || {}); },
    put: function(url, body){ return request("PUT", url, body || {}); },
  };
})();
