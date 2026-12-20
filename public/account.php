<?php
declare(strict_types=1);
require __DIR__.'/../src/config.php';
require __DIR__.'/../src/auth.php';
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header("Content-Security-Policy: default-src 'self'; style-src 'self'; script-src 'self'; form-action 'self'; frame-ancestors 'none'");
$error='';$mode=($_GET['mode']??'')==='register'?'register':'login';$lang=($_GET['lang']??'')==='es'?'es':'en';
if($_SERVER['REQUEST_METHOD']==='POST'){
 try{auth_apply($_POST);$next=auth_user()?'index.html':'account.php?lang='.$lang;header('Location: '.$next, true,303);exit;}
 catch(DomainException $e){$error=$e->getMessage();$mode=($_POST['action']??'')==='register'?'register':'login';}
}
$user=auth_user();$csrf=auth_csrf();$L=fn($en,$es)=>$lang==='es'?$es:$en;
function h($x): string {return htmlspecialchars((string)$x,ENT_QUOTES,'UTF-8');}
?>
<!doctype html><html lang="<?=h($lang)?>"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Supply · Account</title><link rel="stylesheet" href="account.css">
<main class="auth-shell"><aside class="cover"><div class="mark">S</div><h1>Supply</h1><p><?=h($L('Purchase requests','Compras'))?></p><p><?=h($L('Your operational workspace.','Tu espacio de trabajo operativo.'))?></p></aside><section class="auth-panel"><nav><a href="account.php?lang=en&mode=<?=h($mode)?>">EN</a> · <a href="account.php?lang=es&mode=<?=h($mode)?>">ES</a></nav>
<?php if($error):?><p role="alert"><?=h($error)?></p><?php endif;?>
<?php if(!$user):?><h2><?=h($mode==='register'?$L('Create account','Crear cuenta'):$L('Welcome back','Bienvenido de nuevo'))?></h2>
<form method="post"><input type="hidden" name="action" value="<?=h($mode)?>"><input type="hidden" name="csrf" value="<?=h($csrf)?>">
<?php if($mode==='register'):?><label><?=h($L('Full name','Nombre completo'))?><input name="name" required maxlength="80" autocomplete="name"></label><?php endif;?>
<label><?=h($L('Email','Correo electrónico'))?><input name="email" type="email" autocomplete="email" required></label><label><?=h($L('Password','Contraseña'))?><input name="password" type="password" required maxlength="72" autocomplete="<?=h($mode==='register'?'new-password':'current-password')?>"></label>
<button><?=h($mode==='register'?$L('Create account','Crear cuenta'):$L('Sign in','Iniciar sesión'))?></button></form><a href="account.php?lang=<?=h($lang)?>&mode=<?=$mode==='register'?'login':'register'?>"><?=h($mode==='register'?$L('Back to sign in','Volver al inicio de sesión'):$L('Create an account','Crear cuenta'))?></a>
<?php else:?><h2><?=h($L('Account settings','Configuración de cuenta'))?></h2><p><?=h($user['email'])?></p>
<form method="post"><input type="hidden" name="action" value="profile"><input type="hidden" name="csrf" value="<?=h($csrf)?>"><label><?=h($L('Name','Nombre'))?><input name="name" value="<?=h($user['name'])?>" required maxlength="80"></label><button><?=h($L('Save profile','Guardar perfil'))?></button></form>
<h3><?=h($L('Recent activity','Actividad reciente'))?></h3><?php $q=auth_db()->prepare('SELECT event,occurred_at FROM activity WHERE user_id=? ORDER BY id DESC LIMIT 10');$q->execute([$user['id']]);foreach($q as $row):?><p><?=h($row['event'])?> · <?=h(gmdate('Y-m-d H:i',$row['occurred_at']))?> UTC</p><?php endforeach;?>
<form method="post"><input type="hidden" name="action" value="logout"><input type="hidden" name="csrf" value="<?=h($csrf)?>"><button><?=h($L('Sign out','Cerrar sesión'))?></button></form><a href="index.html"><?=h($L('Back to workspace','Regresar al espacio de trabajo'))?></a><?php endif;?></section></main></html>