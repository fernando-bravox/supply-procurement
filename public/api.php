<?php
declare(strict_types=1);
require __DIR__.'/../src/procurement.php';
header('Content-Type: application/json');
header('Cache-Control: no-store');
require __DIR__.'/../src/config.php';
require __DIR__.'/../src/auth.php';
function title(array $input): string {
    $value = $input['title'] ?? null;
    if (!is_string($value) || trim($value)==='' || strlen($value)>80) throw new InvalidArgumentException('Use a description of 1–80 bytes.');
    return trim($value);
}
function number(array $input,string $key,int $max): int {
    $value = $input[$key] ?? null;
    if (!is_int($value) || $value<1 || $value>$max) throw new InvalidArgumentException("Invalid $key.");
    return $value;
}
function option(array $input,string $key,array $allowed): string {
    $value = $input[$key] ?? null;
    if (!in_array($value,$allowed,true)) throw new InvalidArgumentException("Invalid $key.");
    return $value;
}
try {
    $user=auth_user();
    if(!$user){http_response_code(401);echo json_encode(['error'=>'Sign in required.']);exit;}
    $method = $_SERVER['REQUEST_METHOD'];
    if($method==='POST' && isset($_SERVER['HTTP_ORIGIN']) && $_SERVER['HTTP_ORIGIN']!==(getenv('APP_ORIGIN') ?: ((!empty($_SERVER['HTTPS'])?'https':'http').'://'.$_SERVER['HTTP_HOST']))){http_response_code(403);echo json_encode(['error'=>'Invalid origin.']);exit;}
    session_write_close();
    if (!in_array($method,['GET','POST'],true)) throw new InvalidArgumentException('Unsupported method.');
    $input = null;
    if ($method==='POST') {
        if (($_SERVER['CONTENT_TYPE'] ?? '')!=='application/json') throw new InvalidArgumentException('Expected JSON.');
        $input = json_decode(file_get_contents('php://input',false,null,0,4096),true,8,JSON_THROW_ON_ERROR);
        if (!is_array($input)) throw new InvalidArgumentException('Expected an object.');
    }
    $result = procurement($input,$user['id']);
    echo json_encode($result,JSON_THROW_ON_ERROR);
} catch (DomainException|InvalidArgumentException|JsonException $e) {
    http_response_code($e instanceof DomainException ? 409 : 422);
    echo json_encode(['error'=>$e->getMessage()]);
} catch (Throwable $e) {
    http_response_code(503);
    error_log(get_class($e));
    echo json_encode(['error'=>'Check database setup and retry.']);
}