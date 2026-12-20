<?php
declare(strict_types=1);

function procurement(?array $input): array {
    $db = new PDO(getenv('MYSQL_DSN') ?: 'mysql:host=127.0.0.1;dbname=operations;charset=utf8mb4',
        getenv('MYSQL_USER') ?: 'operations', getenv('MYSQL_PASSWORD') ?: '',
        [PDO::MYSQL_ATTR_FOUND_ROWS => true, PDO::ATTR_EMULATE_PREPARES => false, PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    if ($input !== null) {
        $action = $input['action'] ?? '';
        if ($action === 'delete') {
            $q=$db->prepare("DELETE FROM requisitions WHERE id=? AND status='Pending'");
            $q->execute([number($input,'id',2147483647)]);
            if ($q->rowCount()!==1) throw new DomainException('Request already processed or missing.');
        } elseif ($action === 'create' || $action === 'update') {
            $row = [title($input), option($input,'area',['Workshop','Logistics','Facilities']),
                    number($input,'qty',1000),number($input,'cents',10000000)];
            if ($action === 'update') {
                $row[]=number($input,'id',2147483647);
                $q=$db->prepare("UPDATE requisitions SET title=?,area=?,qty=?,cents=? WHERE id=? AND status='Pending'");
                $q->execute($row);
                if ($q->rowCount()!==1) throw new DomainException('Request already processed or missing.');
            } else $db->prepare('INSERT INTO requisitions(title,area,qty,cents) VALUES(?,?,?,?)')->execute($row);
        } else {
            $status = option($input,'action',['Approved','Declined']);
            $id = number($input,'id',2147483647);
            $db->beginTransaction();
            try {
                $update = $db->prepare("UPDATE requisitions SET status=? WHERE id=? AND status='Pending'");
                $update->execute([$status,$id]);
                if ($update->rowCount() !== 1) throw new DomainException('Request already processed or missing.');
                if ($status === 'Approved') {
                    $db->prepare('INSERT INTO purchases(request_id,amount) SELECT id,qty*cents FROM requisitions WHERE id=?')->execute([$id]);
                }
                $db->commit();
            } catch (Throwable $e) {
                $db->rollBack();
                throw $e;
            }
        }
    }
    return $db->query('SELECT r.id,r.title,r.area,r.qty,r.cents,r.status,p.id AS po,p.amount
        FROM requisitions r LEFT JOIN purchases p ON r.id=p.request_id ORDER BY r.id DESC')->fetchAll(PDO::FETCH_ASSOC);
}
