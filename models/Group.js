module.exports = (sequelize, DataTypes) => {
    const Group = sequelize.define('Group', {
      name: { type: DataTypes.STRING, unique: true, allowNull: false },
      isApproved: { type: DataTypes.BOOLEAN, defaultValue: false } // Модерация админом
    }, {});
  
    Group.associate = function(models) {
        Group.belongsToMany(models.User, { 
          through: 'UserGroup', 
          foreignKey: 'groupId',
          as: 'users'
        });
        Group.hasMany(models.Task, { 
          foreignKey: 'groupId',
          as: 'tasks'
        });
        Group.hasMany(models.Subject, { 
          foreignKey: 'groupId',
          as: 'subjects'
        });
        // Если хотим отслеживать, какие группы были созданы через заявки
        Group.hasOne(models.GroupRequest, {
          foreignKey: 'groupId',
          as: 'creationRequest'
        });
      };
    return Group;
  };