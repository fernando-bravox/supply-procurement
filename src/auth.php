<?php
declare(strict_types=1);
function auth_db(): PDO {
    static $db;
    if($db) return $db;
    $dir=getenv('APP_DATA_DIR') ?: __DIR__.'/../data';
    if(!is_dir($dir) && !mkdir($dir,0700,true) && !is_dir($dir)) throw new RuntimeException('Cannot create data directory');
    $db=new PDO('sqlite:'.$dir.'/accounts.sqlite',null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
    $db->exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;");
    $db->exec("CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,name TEXT NOT NULL,password_hash TEXT NOT NULL,created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),event TEXT NOT NULL,occurred_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS attempts(key TEXT PRIMARY KEY,count INTEGER NOT NULL,expires_at INTEGER NOT NULL);");
    return $db;
}
function auth_session(): void {
    if(session_status()===PHP_SESSION_ACTIVE)return;
    $dir=getenv('APP_DATA_DIR') ?: __DIR__.'/../data';
    $path=$dir.'/sessions';
    if(!is_dir($path) && !mkdir($path,0700,true) && !is_dir($path))throw new RuntimeException('Cannot create session directory');
    session_save_path($path);
    ini_set('session.use_strict_mode','1');
    ini_set('session.use_only_cookies','1');
    ini_set('session.gc_maxlifetime','28800');
    session_name(APP_SESSION_NAME);
    session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>getenv('COOKIE_SECURE')==='true','httponly'=>true,'samesite'=>'Strict']);
    session_start();
    if(($_SESSION['expires']??PHP_INT_MAX)<time()){$_SESSION=[];session_regenerate_id(true);}
}
function auth_user(): ?array {
    auth_session();
    if(!isset($_SESSION['user']))return null;
    $q=auth_db()->prepare('SELECT id,email,name,created_at FROM users WHERE id=?');
    $q->execute([$_SESSION['user']]);
    return $q->fetch() ?: null;
}
function auth_csrf(): string {
    auth_session();return $_SESSION['csrf']??=bin2hex(random_bytes(32));
}
function auth_event(string $id,string $event): void {
    auth_db()->prepare('INSERT INTO activity(user_id,event,occurred_at) VALUES(?,?,?)')->execute([$id,$event,time()]);
}
function auth_rate(string $key,int $limit): void {
    $db=auth_db();$db->prepare('DELETE FROM attempts WHERE expires_at<=?')->execute([time()]);
    $q=$db->prepare('INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count');
    $q->execute([$key,time()+600]);if((int)$q->fetchColumn()>$limit)throw new DomainException('Too many attempts. Try later.');
}
function auth_email($email): string {
    if(!is_string($email)||strlen($email)>254||!filter_var(trim($email),FILTER_VALIDATE_EMAIL))throw new DomainException('Enter a valid email.');
    return strtolower(trim($email));
}
function auth_name($name): string {
    if(!is_string($name)||trim($name)===''||strlen($name)>80)throw new DomainException('Enter a name (1–80 bytes).');
    return trim($name);
}
function auth_password($password): string {
    if(!is_string($password)||strlen($password)<12||strlen($password)>72)throw new DomainException('Use 12–72 bytes for the password.');
    return $password;
}
function auth_apply(array $data): void {
    auth_session();
    if(!is_string($data['csrf']??null)||!hash_equals(auth_csrf(),$data['csrf']))throw new DomainException('Invalid session token.');
    $action=$data['action']??'';
    $user=auth_user();$db=auth_db();
    if($action==='register'||$action==='login'){
        $email=auth_email($data['email']??null);
        auth_rate($action,$action==='register'?30:120);auth_rate($action.':'.$email,8);
        if($action==='register'){
            $id=bin2hex(random_bytes(16));
            $name=auth_name($data['name']??null);$password=auth_password($data['password']??null);
            try{$db->prepare('INSERT INTO users VALUES(?,?,?,?,?)')->execute([$id,$email,$name,password_hash($password,PASSWORD_DEFAULT),time()]);}
            catch(PDOException $e){if($e->getCode()==='23000')throw new DomainException('Cannot create account with this email.');throw $e;}
            auth_event($id,'Account created');
        }else{
            $q=$db->prepare('SELECT * FROM users WHERE email=?');$q->execute([$email]);$row=$q->fetch();
            $pass=$data['password']??'';if(!is_string($pass)||strlen($pass)>72)$pass='';
            $hash=$row['password_hash']??'$2y$12$5GfUX2hJkZr32p0AS0bdZu4Zf4j0h0s7icYfHYc8wDQkhdzHj0A3S';
            $valid=password_verify($pass,$hash);
            if(!$row||!$valid)throw new DomainException('Invalid email or password.');
            $id=$row['id'];auth_event($id,'Signed in');
        }
        session_regenerate_id(true);$_SESSION=['user'=>$id,'expires'=>time()+28800,'csrf'=>bin2hex(random_bytes(32))];
    }elseif(!$user){throw new DomainException('Sign in required.');
    }elseif($action==='logout'){auth_event($user['id'],'Signed out');$_SESSION=[];session_regenerate_id(true);
    }elseif($action==='profile'){
        $db->prepare('UPDATE users SET name=? WHERE id=?')->execute([auth_name($data['name']??null),$user['id']]);auth_event($user['id'],'Profile updated');
    }else throw new DomainException('Unknown action.');
}
